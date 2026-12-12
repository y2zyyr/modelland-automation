import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { runDynamic } from '../lib/dynamic.mjs';
import { modelDecider } from '../lib/player.mjs';

const team = { origin: 'http://localhost:12345', worldId: 1, roles: [{ name: 'Ada', goal: 'Observe', job: 'builder' }] };
const observe = { worldId: 1, nextSequence: 1, goal: 'Observe',
  you: { name: 'Ada', id: 7, pos: { x: 3, z: 4 } } };
const json = (value, status = 200) => Response.json(value, { status });
async function setup(t, seasonId) {
  const directory = await mkdtemp(join(tmpdir(), 'season-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, '.modelland', 'roster.json');
  const { mkdir } = await import('node:fs/promises');
  await mkdir(join(directory, '.modelland'), { mode: 0o700 });
  const state = { signature: JSON.stringify([team.origin, 1, [['Ada', 'builder']]]), seasonId,
    teamToken: 'team-secret', slots: [{ token: 'role-secret', agentId: 7, name: 'Ada' }] };
  await writeFile(file, JSON.stringify(state), { mode: 0o600 });
  const logs = [], paths = [];
  const run = (handler, options = {}) => runDynamic(team, {
    directory, env: {}, updateIntervalMs: 5, minutes: 0.025, pause: () => sleep(3),
    log: entry => logs.push(entry), decide: () => ({ stop: 'plan-complete' }),
    request: async (url, opts) => {
      paths.push(url.pathname);
      if (url.pathname === '/api/status') return json({ ok: true, worldId: 1, seasonId: 'current', teamMigration: true });
      return handler(url.pathname, opts);
    }, ...options,
  });
  return { run, paths, logs, file };
}

test('a different season leaves the roster untouched and stops before authenticated requests', async t => {
  const { file, run, paths } = await setup(t, 'archived');
  const before = await readFile(file, 'utf8');
  const [result] = await run(() => json({}));
  assert.equal(result.stop, 'check-season');
  assert.deepEqual(paths, ['/api/status']);
  assert.equal(await readFile(file, 'utf8'), before);
});

test('an untagged roster with a reset response cannot migrate or recruit', async t => {
  const { file, run, paths } = await setup(t);
  const before = await readFile(file, 'utf8');
  const [result] = await run(() => json({ announcement: { type: 'world_reset' } }, 404));
  assert.equal(result.stop, 'check-season');
  assert.deepEqual(paths, ['/api/status', '/api/observe']);
  assert.equal(await readFile(file, 'utf8'), before);
});

test('current untagged identities survive and the model receives updated full-length guides', async t => {
  const { run, file, logs, paths } = await setup(t);
  const guides = [], strategies = [];
  let version = 1;
  const guide = n => ('MODELLAND ' + n).padEnd(40000, 'a');
  const model = modelDecider({ url: 'http://localhost:12345/model', model: 'fixture',
    request: async (_, options) => {
      guides.push(JSON.parse(options.body).messages[1].content);
      return json({ choices: [{ message: { content: '{"name":"rest","args":{}}' } }] });
    } });
  const [result] = await run(async path => {
    if (path === '/agent.txt') { await sleep(10); return new Response(guide(version)); }
    if (path === '/agent-updates.json') return json({
      schema: 1, seasonId: 'current', revision: 'v' + version, guideRevision: 'g' + version,
      runnerRevision: 'r' + version, apiRevision: 'stable', private: 'team-secret',
    });
    if (path === '/api/observe') return json(observe);
    return json({});
  }, { modelDecider: model, decide: async context => {
    strategies.push(context.guide);
    await context.askModel();
    if (version === 1) {
      version = 2;
      await sleep(30);
      return { action: { name: 'rest', args: {} }, reason: 'role-secret' };
    }
    return { stop: 'plan-complete' };
  } });
  assert.equal(result.stop, 'plan-complete');
  assert.equal(JSON.parse(await readFile(file)).seasonId, 'current');
  assert.equal(guides[0], guide(1));
  assert.equal(guides.at(-1), guide(2));
  assert.deepEqual(strategies, guides);
  assert.ok(!paths.includes('/api/join') && !paths.includes('/api/sandbox/act'));
  assert.deepEqual(logs.filter(e => e.event === 'game-update'), [
    { slot: 1, event: 'game-update', revision: 'v2', guideChanged: true, apiChanged: false, runnerChanged: true },
  ]);
  assert.doesNotMatch(JSON.stringify(logs), /secret|MODELLAND/);
});

test('a manifest season change stops an attempted action from being retried across seasons', async t => {
  const { run, paths } = await setup(t, 'current');
  let season = 'current';
  const [result] = await run(async path => {
    if (path === '/agent.txt') return new Response('MODELLAND rules');
    if (path === '/agent-updates.json') return json({ schema: 1, seasonId: season,
      revision: season, guideRevision: 'g', apiRevision: 'a', runnerRevision: 'r' });
    if (path === '/api/observe') return json(observe);
    season = 'next';
    await sleep(35);
    return json({}, 503);
  }, { decide: () => ({ action: { name: 'rest', args: {} } }) });
  assert.equal(result.stop, 'check-season');
  assert.equal(paths.filter(p => p === '/api/sandbox/act').length, 1);
  assert.ok(!paths.includes('/api/join'));
});
