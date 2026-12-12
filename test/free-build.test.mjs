import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadPlan } from '../examples/free-build.mjs';
import { volume } from '../lib/free-build.mjs';
import { CIVIL_ACTIONS, runTeam } from '../lib/team.mjs';

const tile = { name: 'place_block', args: { x: 0, y: 1, z: 2, block: '木板' } };
const row = { name: 'fill', args: { x1: 0, y1: 2, z1: 2, x2: 2, y2: 2, z2: 2, block: '石砖' } };
const config = {
  origin: 'https://modelland.modelyard.dev', worldId: 2, actions: ['set_goal', 'place_block', 'fill'],
  roles: [{ agentId: 1, name: 'Builder', goal: 'Build', tokenEnv: 'KEY' }],
};

async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), 'plan-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'design.json');
  await writeFile(file, JSON.stringify({ world: 2, actions: [row, tile] }));
  return file;
}

test('plan requires explicit permissions, a matching world and bounded materials and coordinates', async t => {
  const file = await fixture(t);
  const plan = await loadPlan(file, config);
  assert.throws(() => plan.checkBounds({ x: 2, z: 3 }));
  assert.doesNotThrow(() => plan.checkBounds({ x: 3, z: 3 }));
  await assert.rejects(loadPlan(file, { ...config, worldId: 1 }));
  await assert.rejects(loadPlan(file, { ...config, actions: CIVIL_ACTIONS }));
  for (const patch of [{ x: -1 }, { z: 1024 }, { y: 55 }, { x: 1.5 }, { block: 'sand' }, { extra: 1 }]) {
    assert.equal(volume({ ...tile, args: { ...tile.args, ...patch } }), 0);
  }
  assert.equal(volume({ ...row, args: { ...row.args, x2: 399 } }), 400);
  assert.equal(volume({ ...row, args: { ...row.args, x2: 200, y2: 3 } }), 0);
});

for (const [message, ok, stop, expected] of [
  ['填好了 3 格石砖。', true, 'plan-complete', 2],
  ['填好了 2 格石砖。', true, 'plan-incomplete', 1],
  ['材料不足', false, 'plan-rejected', 1],
]) {
  test('runner checks receipts before advancing: ' + stop, async t => {
    const decide = await loadPlan(await fixture(t), config);
    const submitted = [];
    const request = async (url, options) => {
      if (url.pathname === '/agent.txt') return new Response('MODELLAND test');
      if (url.pathname === '/agent-updates.json') return Response.json({});
      if (url.pathname === '/api/observe') {
        return Response.json({ worldId: 2, nextSequence: submitted.length + 1, goal: 'Build',
          you: { id: 1, name: 'Builder', pos: { x: 0, z: 2 } } });
      }
      const action = JSON.parse(options.body);
      submitted.push(action);
      return Response.json({ sequence: action.sequence, ok, message });
    };
    const [result] = await runTeam(config, { decide, request, env: { KEY: 'fixture' }, turns: 4, pause: async () => {} });
    assert.equal(result.stop, stop);
    assert.equal(submitted.length, expected);
    assert.match(submitted[0].source, /"fill"/);
    if (expected === 2) assert.match(submitted[1].source, /"place_block"/);
  });
}

test('layer plans validate permissions, full footprint and shape before acting', async t => {
  const file = await fixture(t);
  const layer = { name: 'build_layer', args: { x: 4, y: 20, z: 1, plan: 'WGW/D.F' } };
  await writeFile(file, JSON.stringify({ world: 2, actions: [layer] }));
  await assert.rejects(loadPlan(file, config));
  const plan = await loadPlan(file, { ...config, actions: ['set_goal', 'build_layer'] });
  assert.equal(volume(layer), 5);
  assert.throws(() => plan.checkBounds({ x: 6, z: 3 }));
  assert.throws(() => plan.checkBounds({ x: 7, z: 2 }));
  plan.checkBounds({ x: 7, z: 3 });
  for (const patch of [{ x: 2047 }, { z: 1023 }, { plan: 'G/WW' }, { plan: 'S' }, { plan: '..' }]) {
    assert.equal(volume({ ...layer, args: { ...layer.args, ...patch } }), 0);
  }
});

for (const outcome of ['success', 'rejected', 'wrong-sequence', 'disabled']) {
  test('layer runner: ' + outcome, async t => {
    const file = await fixture(t);
    const layer = { name: 'build_layer', args: { x: 4, y: 20, z: 1, plan: 'WGW/D.F' } };
    const team = { ...config, actions: ['set_goal', 'build_layer'] };
    await writeFile(file, JSON.stringify({ world: 2, actions: [layer] }));
    const decide = await loadPlan(file, team);
    const logs = [];
    let writes = 0;
    const request = async (url, options) => {
      if (url.pathname === '/agent.txt') return new Response('MODELLAND test');
      if (url.pathname === '/agent-updates.json') return Response.json({});
      if (url.pathname === '/api/status') return Response.json({ ok: true, worldId: 2, studio: outcome !== 'disabled' });
      if (url.pathname === '/api/observe') return Response.json({ worldId: 2, nextSequence: 1 + writes,
        goal: 'Build', you: { id: 1, name: 'Builder', pos: { x: 4, z: 1 } } });
      writes++;
      return Response.json({ ok: outcome !== 'rejected', design: { ...layer.args, author: 'private' },
        sequence: outcome === 'wrong-sequence' ? 9 : JSON.parse(options.body).sequence });
    };
    const [result] = await runTeam(team, { decide, request, env: { KEY: 'fixture' }, log: e => logs.push(e),
      turns: 3, pause: async () => {} });
    assert.equal(writes, outcome === 'disabled' ? 0 : 1);
    const location = logs.find(entry => entry.location)?.location;
    if (outcome === 'success') {
      assert.equal(result.stop, 'plan-complete');
      assert.equal(location.watchUrl, 'https://modelland.modelyard.dev/?world=2&x=4&z=1&y=20');
      assert.doesNotMatch(JSON.stringify(logs), /private|fixture/);
    } else {
      assert.equal(result.stop, outcome === 'disabled' ? 'invalid-frontier' : 'plan-rejected');
      assert.equal(location, undefined);
    }
  });
}
