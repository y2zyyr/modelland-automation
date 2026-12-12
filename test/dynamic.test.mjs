import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, stat, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';
import { runDynamic } from '../lib/dynamic.mjs';

const config = { origin: 'https://modelland.modelyard.dev', worldId: 2,
  roles: [{ name: 'Ada', job: 'builder', goal: 'Build' }] };
async function setup(t) {
  const directory = await mkdtemp(join(tmpdir(), 'dynamic-team-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const logs = [];
  let joins = 0;
  let observations = 0;
  const run = async (overrides = {}, team = config) => {
    const controller = new AbortController();
    const request = async (url, opts) => {
      if (url.pathname === '/api/status') return Response.json({ ok: true, worldId: 2 });
      if (url.pathname === '/agent.txt') return new Response('MODELLAND Guide');
      if (url.pathname === '/api/join') {
        joins++;
        assert.equal(JSON.parse(opts.body).teamToken, joins === 1 ? undefined : 'TEAM_SECRET');
        if (overrides.join) return overrides.join();
        return Response.json({ teamToken: 'TEAM_SECRET', name: 'Ada' + joins, agentId: joins, worldId: 2, token: 'SECRET' + joins });
      }
      if (url.pathname === '/api/observe') {
        observations++;
        assert.equal(opts.headers.Authorization, 'Bearer SECRET' + joins);
        const result = overrides.observe?.(observations);
        if (result) return result;
        return Response.json({ worldId: 2, nextSequence: 1, goal: 'Build',
          you: { name: 'Ada' + joins, id: joins, pos: { x: 1, z: 1 } } });
      }
      return Response.json({});
    };
    return runDynamic(team, { directory, request, signal: controller.signal, minutes: 0.01,
      log: entry => logs.push(entry), pause: () => delay(1),
      decide: () => { controller.abort(); return { deferMs: 5000, reason: 'SECRET' }; } });
  };
  return { run, logs, file: join(directory, '.modelland/roster.json'), joins: () => joins };
}

test('restart and temporary outage use the same private identity', async t => {
  const { run, logs, file, joins } = await setup(t);
  await run({ observe: n => n === 1 ? Response.json({ dead: true }, { status: 503 }) : null });
  await run();
  assert.equal(joins(), 1);
  assert.equal((await stat(file)).mode & 0o777, 0o600);
  assert.equal(JSON.parse(await readFile(file)).slots[0].token, 'SECRET1');
  assert.doesNotMatch(JSON.stringify(logs), /SECRET/);
});

test('only explicit death replaces the same job, once', async t => {
  const { run, joins } = await setup(t);
  await run({ observe: n => n === 1 ? Response.json({ dead: true }) : null });
  assert.equal(joins(), 2);
  await run();
  assert.equal(joins(), 2);
});

test('uncertain join survives restart without reposting', async t => {
  const { run, joins } = await setup(t);
  await run({ join: () => { throw new Error('lost receipt'); } });
  assert.equal((await run())[0].stop, 'join-unconfirmed');
  assert.equal(joins(), 1);
});

test('limit and rate responses back off across restarts', async t => {
  for (const status of [400, 429]) {
    const { run, joins } = await setup(t);
    await run({ join: () => Response.json({}, { status }) });
    await run();
    assert.equal(joins(), 1);
  }
});

test('a second controller cannot join while the first owns the roster', async t => {
  const { run, joins } = await setup(t);
  await run({ join: async () => {
    await assert.rejects(run(), /Another dynamic/);
    return Response.json({}, { status: 503 });
  } });
  assert.equal(joins(), 1);
});

test('a killed CLI releases the lock and restores the same role on restart', async t => {
  const { createServer } = await import('node:http');
  const { spawn } = await import('node:child_process');
  const { once } = await import('node:events');
  const { writeFile } = await import('node:fs/promises');
  const directory = await mkdtemp(join(tmpdir(), 'dynamic-process-'));
  const seen = [];
  let registrations = 0;
  const server = createServer((req, res) => {
    if (req.url === '/agent.txt') return res.end('MODELLAND Guide');
    if (req.url.startsWith('/api/join')) {
      registrations++;
      return res.end(JSON.stringify({ worldId: 2, name: 'Ada', token: 'SECRET', agentId: 1 }));
    }
    if (req.url === '/api/observe') {
      seen.push(req.headers.authorization);
      return res.end(JSON.stringify({ worldId: 2, nextSequence: 1, busy: true,
        you: { id: 1, name: 'Ada' } }));
    }
    res.end(JSON.stringify({ ok: true, worldId: 2 }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    server.close();
    await rm(directory, { recursive: true, force: true });
  });
  const file = join(directory, 'team.json');
  await writeFile(file, JSON.stringify({ ...config, origin: 'http://127.0.0.1:' + server.address().port }));
  for (let cycle = 1; cycle <= 2; cycle++) {
    const child = spawn(process.execPath, ['cli.mjs', '--dynamic', file, '1']);
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
    const closed = once(child, 'close');
    try {
      for (let retry = 0; retry < 150 && seen.length < cycle; retry++) await delay(20);
      assert.equal(seen.length, cycle, output);
      assert.doesNotMatch(output, /SECRET/);
    } finally {
      child.kill('SIGKILL');
      await closed;
    }
  }
  assert.deepEqual(seen, ['Bearer SECRET', 'Bearer SECRET']);
  assert.equal(registrations, 1);
});

test('a failed response with a death-shaped body never frees the slot', async t => {
  const { run, joins } = await setup(t);
  await run({ observe: () => Response.json({ dead: true }, { status: 404 }) });
  await run();
  assert.equal(joins(), 1);
});

test('more than thirty jobs fail before any registration', async t => {
  const { run, joins } = await setup(t);
  await assert.rejects(run({}, { ...config, roles: Array(31).fill(config.roles[0]) }), /thirty/);
  assert.equal(joins(), 0);
});

async function legacyTeam(t) {
  const directory = await mkdtemp(join(tmpdir(), 'legacy-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, '.modelland/roster.json');
  const logs = [];
  const migrations = [];
  const joins = [];
  const team = { ...config, legacyTokenEnvs: ['OTHER_WORLD'], roles: [
    { ...config.roles[0], agentId: 7, tokenEnv: 'FIRST' },
    { name: 'Bea', goal: 'Help', job: 'courier' },
  ] };
  let observed = 0;
  let decisions = 0;
  async function run({ mode = 'success', extra = 'SECRET2' } = {}) {
    const controller = new AbortController();
    const request = async (url, opts) => {
      if (url.pathname === '/agent.txt') return new Response('MODELLAND Guide');
      if (url.pathname === '/agent-updates.json') return Response.json({});
      if (url.pathname === '/api/status') return Response.json({ ok: true, worldId: 2, teamMigration: mode !== 'disabled' });
      if (url.pathname === '/api/observe') {
        const token = opts.headers.Authorization.slice(7);
        const other = token === 'SECRET2';
        if (other && mode === 'offline') return Response.json({ dead: true }, { status: 503 });
        if (other && mode === 'dead') return Response.json({ dead: true });
        observed++;
        return Response.json({ worldId: other ? 1 : 2, nextSequence: 1, goal: 'Build',
          ...(other && mode === 'mixed' ? { teamId: 'another' } : {}),
          you: { name: token === 'SECRET3' ? 'Bea' : 'Ada', id: token === 'SECRET3' ? 8 : 7, pos: { x: 2, z: 2 } } });
      }
      if (url.pathname === '/api/team/migrate') {
        migrations.push({ body: JSON.parse(opts.body), redirect: opts.redirect, method: opts.method });
        if (mode === 'lost') throw new Error('SECRET receipt lost');
        if (mode === 'rejected') return Response.json({ error: 'SECRET' }, { status: 409 });
        return Response.json({ teamId: 'group', teamToken: 'TEAM_SECRET',
          count: mode === 'short' ? 0 : JSON.parse(opts.body).tokens.length });
      }
      if (url.pathname === '/api/join') {
        joins.push(JSON.parse(opts.body));
        return Response.json({ teamId: 'group', name: 'Bea', token: 'SECRET3', agentId: 8, worldId: 2 });
      }
      throw new Error('unexpected call');
    };
    await runDynamic(team, { directory, request, env: { FIRST: 'SECRET1', OTHER_WORLD: extra },
      decide: () => { decisions++; controller.abort(); return { deferMs: 1000 }; },
      pause: () => delay(1), signal: controller.signal, minutes: 0.006, log: item => logs.push(item) });
    return JSON.parse(await readFile(file, 'utf8'));
  }
  return { run, file, logs, migrations, joins, activity: () => ({ decisions, observed }) };
}

test('legacy roster migrates living members across worlds once before recruiting', async t => {
  const f = await legacyTeam(t);
  const state = await f.run();
  assert.equal(state.teamToken, 'TEAM_SECRET');
  assert.equal(state.teamId, 'group');
  assert.equal(state.slots[0].token, 'SECRET1');
  assert.equal(state.slots[1].token, 'SECRET3');
  assert.equal((await stat(f.file)).mode & 0o777, 0o600);
  assert.deepEqual(f.joins, [{ name: 'Bea', teamToken: 'TEAM_SECRET' }]);
  await f.run();
  assert.deepEqual(f.migrations, [{ body: { tokens: ['SECRET1', 'SECRET2'] }, method: 'POST', redirect: 'error' }]);
  assert.doesNotMatch(JSON.stringify(f.logs), /SECRET/);
});

test('an ambiguous migration retries the exact saved cohort after a restart', async t => {
  const f = await legacyTeam(t);
  const pending = await f.run({ mode: 'lost' });
  assert.deepEqual(pending.migrationTokens, ['SECRET1', 'SECRET2']);
  assert.equal(f.joins.length, 0);
  assert.ok(f.activity().decisions > 0);
  const restored = await f.run({ extra: 'DIFFERENT' });
  assert.deepEqual(f.migrations[0], f.migrations[1]);
  assert.equal(restored.teamId, 'group');
  assert.equal(restored.migrationTokens, undefined);
  assert.equal(f.joins[0].teamToken, 'TEAM_SECRET');
});

test('migration failures preserve control and block recruiting even with vacancies', async t => {
  for (const mode of ['offline', 'mixed', 'disabled', 'short', 'rejected']) {
    const f = await legacyTeam(t);
    const state = await f.run({ mode });
    assert.equal(state.slots[0].token, 'SECRET1');
    assert.equal(state.teamToken, undefined);
    assert.equal(f.joins.length, 0);
    assert.ok(f.activity().decisions > 0);
    assert.equal(f.migrations.length, ['short', 'rejected'].includes(mode) ? 1 : 0);
    assert.doesNotMatch(JSON.stringify(f.logs), /SECRET/);
  }
});

test('only an explicit successful death observation excludes a legacy identity', async t => {
  const f = await legacyTeam(t);
  await f.run({ mode: 'dead' });
  assert.deepEqual(f.migrations[0].body.tokens, ['SECRET1']);
});
