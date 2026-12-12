import { DatabaseSync } from 'node:sqlite';
import { chmodSync, lstatSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { runTeam, throttle, validateTeam } from './team.mjs';
import { CheckError, worldStatus } from './preflight.mjs';
import { pioneerNames } from './studio.mjs';

function loadState(file, signature) {
  try {
    const stat = lstatSync(file);
    if (!stat.isFile() || (stat.mode & 0o077)) throw new CheckError('Roster requires private file permissions');
    const state = JSON.parse(readFileSync(file, 'utf8'));
    if (state.signature !== signature || !Array.isArray(state.slots)) throw new CheckError('Roster configuration mismatch');
    return state;
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return { signature, slots: [] };
  }
}

function save(file, state) {
  const temp = file + '.' + randomUUID();
  writeFileSync(temp, JSON.stringify(state), { mode: 0o600, flag: 'wx', flush: true });
  renameSync(temp, file);
}

// Persist the exact cohort before POST. A lost response must never lead to a
// smaller retry group or an uncredentialed replacement registration.
async function migrateRoster(state, config, env, origin, request, signal, file) {
  if (!state.migrationTokens) {
    const extra = config.legacyTokenEnvs ?? [];
    if (!Array.isArray(extra) || state.slots.some(slot => slot?.pending)) return false;
    const members = new Map(state.slots.filter(slot => slot?.token).map(slot => [slot.token, slot]));
    for (const key of extra) {
      const token = typeof key === 'string' && env[key]?.trim();
      if (!token) return false;
      if (!members.has(token)) members.set(token, null);
    }
    const tokens = [];
    const seen = new Set();
    for (const [token, slot] of members) {
      const response = await request(new URL('/api/observe', origin), {
        headers: { Authorization: 'Bearer ' + token }, redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
      });
      if (response.status !== 200) return false;
      const obs = await response.json();
      if (obs.retired === true) {
        retire(file, state);
        return false;
      }
      if (obs.dead === true) continue;
      if (!Number.isSafeInteger(obs.you?.id) || !Number.isSafeInteger(obs.worldId)
          || obs.teamId || obs.you.teamId || (slot && (obs.worldId !== config.worldId
            || obs.you.id !== slot.agentId || obs.you.name !== slot.name))) return false;
      const identity = obs.worldId + ':' + obs.you.id;
      if (seen.has(identity)) return false;
      seen.add(identity);
      tokens.push(token);
    }
    if (!tokens.length || tokens.length > 30) return false;
    state.migrationTokens = tokens;
    save(file, state);
  }
  const tokens = state.migrationTokens;
  const response = await request(new URL('/api/team/migrate', origin), {
    method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tokens }), signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
  });
  if (response.status !== 200) return false;
  const { teamId, teamToken, count } = await response.json();
  if (typeof teamId !== 'string' || !teamId.trim() || typeof teamToken !== 'string'
      || !teamToken.trim() || count !== tokens.length) return false;
  const updated = { ...state, teamId, teamToken };
  delete updated.migrationTokens;
  save(file, updated);
  Object.assign(state, { teamId, teamToken });
  delete state.migrationTokens;
  return true;
}

function retire(file, state) {
  state.retired = true;
  delete state.exitPreview;
  delete state.exitPending;
  save(file, state);
}

function rosterIdentity(config) {
  const origin = new URL(config.origin);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if (origin.href !== origin.origin + '/' || (origin.origin !== 'https://modelland.modelyard.dev'
      && !(local && ['http:', 'https:'].includes(origin.protocol)))) throw new CheckError('Invalid team origin');
  return JSON.stringify([origin.origin, config.worldId, config.roles.map(r => [r.name, r.job])]);
}

export async function teamExit(config, { directory, confirm = false, ask, request = fetch, env = process.env }) {
  const signature = rosterIdentity(config);
  const root = join(directory, '.modelland');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (!lstatSync(root).isDirectory()) throw new CheckError('Invalid roster directory');
  chmodSync(root, 0o700);
  const file = join(root, 'roster.json');
  const lock = new DatabaseSync(join(root, 'session.lock'));
  try {
    try { lock.exec('BEGIN EXCLUSIVE'); }
    catch { throw new CheckError('Stop your dynamic controller first'); }
    const state = loadState(file, signature);
    if (state.retired) return { retired: true };
    const supplied = env.MODELLAND_TEAM_TOKEN?.trim();
    if (supplied && state.teamToken && supplied !== state.teamToken) throw new CheckError('Team credential mismatch');
    const teamToken = state.teamToken || supplied;
    if (!teamToken || state.migrationTokens) throw new CheckError('A confirmed team credential is required');
    const body = { teamToken };
    if (confirm) {
      const preview = state.exitPreview;
      if (!preview || preview.teamId !== state.teamId || preview.expires <= Date.now()) {
        throw new CheckError('Run --exit-preview again');
      }
      const answer = await ask(preview.teamId);
      if (answer !== 'EXIT ' + preview.teamId || preview.expires <= Date.now()) {
        throw new CheckError('Exit not confirmed');
      }
      Object.assign(body, { confirm: answer, expires: preview.expires, confirmation: preview.confirmation });
      state.exitPending = true;
      delete state.exitPreview;
      save(file, state);
    }
    const endpoint = confirm ? '/api/team/exit' : '/api/team/exit-preview';
    const response = await request(new URL(endpoint, config.origin), {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new CheckError('Exit status uncertain. Run --exit-preview again');
    const result = await response.json();
    if (result.retired === true) {
      retire(file, state);
      return { retired: true };
    }
    const { teamId, members, count, expires, confirmation } = result;
    if (confirm || typeof teamId !== 'string' || !teamId || (state.teamId && state.teamId !== teamId)
        || !Array.isArray(members) || members.length !== count || !Number.isSafeInteger(expires)
        || expires <= Date.now() || !/^[a-f0-9]{64}$/.test(confirmation)) throw new CheckError('Invalid exit preview');
    state.teamId = teamId;
    state.teamToken = teamToken;
    state.exitPreview = { teamId, expires, confirmation };
    delete state.exitPending;
    save(file, state);
    return { teamId, count, expires, members: members.map(({ worldId, agentId, name }) => ({ worldId, agentId, name })) };
  } finally { lock.close(); }
}

export async function runDynamic(config, { directory, request = fetch, env = process.env,
  decide, log = () => {}, signal, updateIntervalMs, minutes = 10, pause = sleep, isPaused = () => false, modelDecider } = {}) {
  if (config.blueprintFile || typeof decide !== 'function') throw new CheckError('Use a team strategy for dynamic mode');
  if (!Array.isArray(config.roles) || !config.roles.length || config.roles.length > 30) {
    throw new CheckError('A team requires one to thirty job slots');
  }
  const placeholders = config.roles.map((role, index) => ({ ...role, agentId: index + 1, tokenEnv: String(index) }));
  const { origin, concurrent } = validateTeam({ ...config, roles: placeholders },
    Object.fromEntries(placeholders.map(role => [role.tokenEnv, 'slot-' + role.agentId])));
  const signature = rosterIdentity(config);
  const root = join(directory, '.modelland');
  mkdirSync(root, { recursive: true, mode: 0o700 });
  if (!lstatSync(root).isDirectory()) throw new CheckError('Invalid roster directory');
  chmodSync(root, 0o700);
  // The OS releases this independent lock on a crash. Roster writes remain durable.
  const lock = new DatabaseSync(join(root, 'session.lock'));
  const file = join(root, 'roster.json');
  const active = new Map();
  const shutdown = new AbortController();
  signal = signal ? AbortSignal.any([signal, shutdown.signal]) : shutdown.signal;
  try {
    try { lock.exec('BEGIN EXCLUSIVE'); }
    catch { throw new CheckError('Another dynamic controller is using this roster'); }
    const state = loadState(file, signature);
    const retiredResults = () => config.roles.map(() => ({ stop: 'retired' }));
    if (state.retired) return retiredResults();
    if (state.exitPending) throw new CheckError('Exit status uncertain. Run --exit-preview again');
    let seasonMismatch = false;
    function stopSeason() {
      if (!seasonMismatch) log({ event: 'check-season' });
      seasonMismatch = true;
      shutdown.abort();
      return config.roles.map(() => ({ stop: 'check-season' }));
    }
    const status = await worldStatus(config.worldId, origin, request);
    if (state.seasonId && state.seasonId !== status.seasonId) return stopSeason();
    const untagged = !state.seasonId && Boolean(status.seasonId);
    const existingTeam = state.teamToken || state.teamId;
    const supplied = env.MODELLAND_TEAM_TOKEN?.trim();
    if (state.teamToken && supplied && supplied !== state.teamToken) throw new CheckError('Team credential mismatch');
    if (!state.migrationTokens) state.teamToken ||= supplied;
    const { slots } = state;
    if (slots.length > config.roles.length) throw new CheckError('Unexpected roster entries');
    const deadline = Date.now() + minutes * 60000;
    const limited = throttle(request, concurrent);
    const observations = new Map();
    const stops = new Map();
    const finished = new Set();
    const emit = (index, event) => log({ slot: index + 1, event });
    const running = () => !signal?.aborted && Date.now() < deadline;
    const wait = ms => pause(Math.max(1, Math.min(ms, deadline - Date.now())));
    let fatal;
    const names = new Map(config.roles.map((r, i) => [r.name, i]));
    const resolveName = name => slots[names.get(name)]?.name ?? name;
    const identities = new Set();
    for (const [i, role] of config.roles.entries()) {
      if (slots[i]?.pending && role.recoveredTokenEnv) {
        const token = env[role.recoveredTokenEnv]?.trim();
        if (!token) throw new CheckError('Missing recovered credential');
        const res = await request(new URL('/api/observe', origin), {
          headers: { Authorization: 'Bearer ' + token }, redirect: 'error', signal: AbortSignal.timeout(15000),
        });
        const obs = await res.json();
        if (obs.retired === true) {
          retire(file, state);
          return retiredResults();
        }
        if (res.status !== 200 || obs.dead || obs.worldId !== config.worldId
            || !Number.isSafeInteger(role.recoveredAgentId) || obs.you?.id !== role.recoveredAgentId
            || typeof obs.you.name !== 'string') throw new CheckError('Recovered identity mismatch');
        slots[i] = { token, agentId: obs.you.id, name: obs.you.name };
      }
      if (!slots[i] && (role.agentId !== undefined || role.tokenEnv !== undefined)) {
        const token = env[role.tokenEnv]?.trim();
        if (!token || !Number.isSafeInteger(role.agentId) || role.agentId < 1) throw new CheckError('Invalid seed identity');
        slots[i] = { token, agentId: role.agentId, name: role.name };
      }
      const slot = slots[i];
      if (slot?.token) {
        if (identities.has(slot.token) || identities.has(slot.agentId)) throw new CheckError('Duplicate identity');
        identities.add(slot.token);
        identities.add(slot.agentId);
      }
    }
    if (untagged) {
      // A successful authenticated observation is proof for older rosters without a season tag.
      // Never infer the season from a name, a numeric ID or a reset announcement alone.
      const existing = slots.filter(slot => slot?.token);
      if (state.migrationTokens || (!existing.length && (existingTeam || slots.some(slot => slot && !slot.rejected)))) {
        return stopSeason();
      }
      for (const slot of existing) {
        const response = await limited(new URL('/api/observe', origin), {
          headers: { Authorization: 'Bearer ' + slot.token }, redirect: 'error',
          signal: AbortSignal.any([signal, AbortSignal.timeout(15000)]),
        });
        if (response.status !== 200) return stopSeason();
        const obs = await response.json();
        if (obs.retired === true) {
          retire(file, state);
          return retiredResults();
        }
        if (obs.seasonId && obs.seasonId !== status.seasonId) return stopSeason();
        if (obs.dead === true) continue;
        if (obs.worldId !== config.worldId || obs.you?.id !== slot.agentId || obs.you.name !== slot.name) {
          return stopSeason();
        }
      }
      state.seasonId = status.seasonId;
    }
    save(file, state);
    const legacy = !state.teamToken && (state.migrationTokens || state.teamId || slots.some(slot => slot && !slot.rejected)
      || config.legacyTokenEnvs?.length);
    let canRecruit = !legacy;
    try {
      if (legacy && status.teamMigration && running() && !isPaused()) {
        canRecruit = await migrateRoster(state, config, env, origin, limited, signal, file);
        if (canRecruit) log({ event: 'team-migrated' });
      }
    } catch (error) {
      if (!legacy) throw error;
      canRecruit = false;
    }
    if (state.retired) return retiredResults();
    if (!canRecruit) log({ event: 'migration-pending' });
    if (config.actions?.some(name => pioneerNames.includes(name)) && status && !status.pioneer) {
      throw new CheckError('Pioneer actions unavailable in this world');
    }
    if (config.actions?.includes('farm_control') && status && !status.farmControl) {
      throw new CheckError('Farm control unavailable in this world');
    }

    function stopTeam() {
      canRecruit = false;
      shutdown.abort();
      retire(file, state);
      log({ event: 'team-retired' });
    }

    function start(i) {
      const slot = slots[i];
      const role = { ...config.roles[i], name: slot.name, agentId: slot.agentId, tokenEnv: 'CONTROL' };
      const task = runTeam({ ...config, roles: [role] }, {
        env: { CONTROL: slot.token }, request: limited, seasonId: state.seasonId, updateIntervalMs, observations, pause, signal, isPaused, modelDecider,
        minutes: (deadline - Date.now()) / 60000,
        decide(context) {
          for (const key of ['recipient', 'mason']) {
            if (context.role[key]) context.role[key] = resolveName(context.role[key]);
          }
          return decide(context);
        },
        log(entry) {
          // Only fixed event metadata crosses the dynamic controller's logging boundary.
          const { event, action, ok, sequence, stop } = entry;
          if (event === 'game-update') {
            const { revision, guideChanged, apiChanged, runnerChanged } = entry;
            const sensitive = state.teamToken === revision || slots.some(member => member?.token === revision);
            log({ slot: i + 1, event, ...(sensitive ? {} : { revision }), guideChanged, apiChanged, runnerChanged });
          } else {
            log({ slot: i + 1, event, action, ok, sequence, stop });
          }
        },
      }).then(([result]) => {
        if (state.retired) return;
        if (result.stop === 'check-season') return stopSeason();
        if (seasonMismatch) return;
        if (result.stop === 'retired') return stopTeam();
        if (result.stop === 'dead') {
          if (canRecruit) {
            slots[i] = { replace: true };
            save(file, state);
          } else {
            finished.add(i);
            stops.set(i, 'migration-pending');
          }
        } else if (result.stop === 'invalid-room' || result.stop === 'runner-error') {
          slot.retryAt = Date.now() + 15000;
        } else {
          stops.set(i, result.stop);
          finished.add(i);
        }
      }).catch(error => {
        fatal = error;
        shutdown.abort();
      }).finally(() => active.delete(i));
      active.set(i, task);
    }

    async function register(i) {
      if (state.seasonId) {
        const latest = await worldStatus(config.worldId, origin, limited);
        if (latest.seasonId !== state.seasonId) return stopSeason();
        if (!running()) return;
      }
      slots[i] = { pending: true };
      save(file, state);
      let response;
      try {
        response = await limited(new URL('/api/join?world=' + config.worldId, origin), {
          method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ name: config.roles[i].name, teamToken: state.teamToken }),
          signal: AbortSignal.any([shutdown.signal, AbortSignal.timeout(15000)]),
        });
        if (state.retired) return;
        if (response.status === 410) {
          stopTeam();
          return;
        }
        if (response.status === 429 || response.status === 400) {
          const seconds = Number(response.headers.get('retry-after'));
          state.retryAt = Date.now() + Math.max(60, Number.isFinite(seconds) ? seconds : 0) * 1000;
          slots[i] = { replace: true, rejected: true };
          save(file, state);
          emit(i, 'join-backoff');
          return;
        }
        if (response.status !== 200) throw new Error();
        const { token, agentId, name, worldId, teamToken, teamId, seasonId } = await response.json();
        if (seasonId && state.seasonId && seasonId !== state.seasonId) return stopSeason();
        if (state.teamToken && teamToken && state.teamToken !== teamToken) throw new Error();
        if (state.teamId && teamId && state.teamId !== teamId) throw new Error();
        if (worldId !== config.worldId || typeof token !== 'string' || !token.trim()
            || !Number.isSafeInteger(agentId) || agentId < 1 || typeof name !== 'string' || !name.trim()
            || slots.some(slot => slot?.agentId === agentId || slot?.token === token)) throw new Error();
        slots[i] = { token, agentId, name };
        if (typeof teamToken === 'string' && teamToken.trim()) state.teamToken = teamToken;
        if (typeof teamId === 'string' && teamId.trim()) state.teamId = teamId;
        if (!state.teamToken) {
          canRecruit = false;
          emit(i, 'missing-team-credential');
        }
      } catch (error) {
        if (state.retired) {
          if (error.name === 'AbortError') return;
          throw error;
        }
        if (!state.teamToken) canRecruit = false;
        emit(i, 'join-unconfirmed');
        return;
      }
      save(file, state);
      emit(i, 'joined');
    }

    while (running() && finished.size < config.roles.length) {
      for (let i = 0; i < config.roles.length && running() && !isPaused(); i++) {
        if (active.has(i) || finished.has(i)) continue;
        if (!slots[i] || slots[i].replace) {
          if (!canRecruit) {
            finished.add(i);
            stops.set(i, 'migration-pending');
            continue;
          }
          if (state.retryAt > Date.now()) continue;
          await register(i);
          if (state.retired) break;
        }
        if (slots[i]?.pending) {
          emit(i, 'reconciliation-required');
          finished.add(i);
        } else if (slots[i]?.token && !(slots[i].retryAt > Date.now()) && running()) {
          start(i);
        }
      }
      if (running() && finished.size < config.roles.length) await wait(1000);
    }
    await Promise.all(active.values());
    if (fatal) throw fatal;
    if (seasonMismatch) return stopSeason();
    if (state.retired) return retiredResults();
    return config.roles.map((_, i) => {
      if (slots[i]?.pending) return { stop: 'join-unconfirmed' };
      return { stop: stops.get(i) ?? (slots[i]?.token ? 'stopped' : 'unfilled') };
    });
  } finally {
    shutdown.abort();
    await Promise.allSettled(active.values());
    lock.close();
  }
}
