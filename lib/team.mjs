import { capabilities } from './frontier.mjs';
import { runPlayer } from './player.mjs';

export const CIVIL_ACTIONS = ['set_goal', 'gather', 'give', 'move_to', 'build_house', 'consume', 'rest', 'rest_sheltered'];
const watchActions = new Set([...capabilities.keys(), 'farm_control', 'place_block', 'fill', 'set_goal', 'gather', 'give', 'move_to', 'build_house', 'consume', 'rest', 'rest_sheltered',
  'craft', 'store_item', 'take_item', 'stop_building', 'stop_expedition', 'say', 'offer', 'accept', 'decline',
  'found_nation', 'swear_allegiance', 'claim_area', 'coronate', 'command', 'declare_war', 'attack', 'claim_throne']);

export function throttle(request, concurrent) {
  let active = 0;
  const queue = [];
  return async (url, options) => {
    if (active >= concurrent) await new Promise((resolve) => queue.push(resolve));
    else active++;
    try {
      options?.signal?.throwIfAborted();
      return await request(url, options);
    } finally {
      const next = queue.shift();
      if (next) next();
      else active--;
    }
  };
}

export function validateTeam(config, env) {
  const origin = new URL(config.origin);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(origin.hostname);
  if (origin.origin !== 'https://modelland.modelyard.dev' && !(local && ['http:', 'https:'].includes(origin.protocol))) {
    throw new Error('Use the official MODELLAND origin or a loopback test world');
  }
  if (origin.href !== origin.origin + '/') throw new Error('Use an origin without credentials, path, query or fragment');
  if (!Number.isSafeInteger(config.worldId) || config.worldId < 1 || !Array.isArray(config.roles)
      || config.roles.length < 1 || config.roles.length > 30) throw new Error('Set worldId and configure 1–30 roles');
  const roleIds = new Set();
  const names = new Set();
  const tokens = new Set();
  const roles = config.roles.map((role) => {
    const token = typeof role.tokenEnv === 'string' && env[role.tokenEnv]?.trim();
    if (!token || tokens.has(token) || !Number.isSafeInteger(role.agentId) || role.agentId < 1
        || roleIds.has(role.agentId) || typeof role.name !== 'string' || !role.name.trim()
        || names.has(role.name) || typeof role.goal !== 'string' || !role.goal.trim()) {
      throw new Error('Each role needs a distinct name, agentId, token environment variable and goal');
    }
    names.add(role.name);
    roleIds.add(role.agentId);
    tokens.add(token);
    return { role, token };
  });
  const actionList = config.actions ?? CIVIL_ACTIONS;
  if (!Array.isArray(actionList) || !actionList.includes('set_goal') || actionList.some((name) => !watchActions.has(name))) {
    throw new Error('Configure supported actions, including set_goal');
  }
  const concurrent = config.concurrentRequests ?? 2;
  if (!Number.isInteger(concurrent) || concurrent < 1 || concurrent > 4) throw new Error('concurrentRequests must be 1–4');
  const strategy = config.strategy ?? 'starter-outpost';
  if (typeof strategy !== 'string' || !strategy) throw new Error('Set a strategy label');
  return { origin, roles, actionList, concurrent, strategy };
}

export async function runTeam(config, { decide, env = process.env, request = fetch, log = () => {}, signal,
  turns = Infinity, minutes = Infinity, pause, isPaused, modelDecider, seasonId, updateIntervalMs, observations = new Map() } = {}) {
  const { origin, roles, actionList, concurrent, strategy } = validateTeam(config, env);
  if (typeof decide !== 'function') throw new Error('Supply a strategy function');
  const retirement = new AbortController();
  signal = signal ? AbortSignal.any([signal, retirement.signal]) : retirement.signal;
  const limitedRequest = throttle(request, concurrent);
  return Promise.all(roles.map(async ({ role, token }) => {
    const emit = (entry) => log({ time: new Date().toISOString(), strategy, role: role.name, ...entry });
    try {
      const result = await runPlayer({
        origin, token, seasonId, updateIntervalMs, request: limitedRequest, goal: role.goal, actionList, signal, turns, minutes, pause, isPaused,
        onObservation(obs) {
          if (obs.worldId !== config.worldId || obs.you.id !== role.agentId || obs.you.name !== role.name) return false;
          observations.set(role.name, {
            name: role.name, position: obs.you.pos, inventory: obs.you.inventory || {},
            busy: Boolean(obs.busy || obs.construction || obs.expedition),
            outpostComplete: Boolean(role.site && obs.nearbyBuildings?.some((b) => b.blueprint === 'shelter'
              && b.x === role.site.x && b.z === role.site.z && b.status === 'complete')),
          });
          return true;
        },
        async decide(observation, abort, guide) {
          const decision = await decide({
            role: structuredClone(role),
            observation: structuredClone(observation),
            team: structuredClone([...observations.values()]),
            signal: abort, guide,
            askModel: modelDecider ? () => modelDecider(observation, abort, guide) : undefined,
          });
          if (decision?.stop) return { stop: decision.stop };
          const reason = String(decision?.reason || '').slice(0, 150);
          emit({ event: 'strategy', reason });
          return decision?.action ?? (Number.isFinite(decision?.deferMs) ? { deferMs: decision.deferMs } : null);
        },
        log(entry) {
          // Action arguments and server messages may contain sensitive player data.
          emit({ event: entry.event, ...(entry.name ? { action: entry.name, ok: entry.ok } : {}),
            ...(entry.sequence !== undefined ? { sequence: entry.sequence } : {}),
            ...(entry.location ? { location: entry.location } : {}),
            ...(entry.event === 'game-update' ? {
              revision: entry.revision, guideChanged: entry.guideChanged,
              apiChanged: entry.apiChanged, runnerChanged: entry.runnerChanged,
            } : {}) });
        },
      });
      if (result.stop === 'retired' || result.stop === 'check-season') retirement.abort();
      emit({ event: 'stop', ...result });
      return { role: role.name, ...result };
    } catch {
      emit({ event: 'stop', stop: 'runner-error' });
      return { role: role.name, stop: 'runner-error' };
    } finally {
      observations.delete(role.name);
    }
  }));
}
