import assert from 'node:assert/strict';
import test from 'node:test';
import { decide } from '../examples/farm.mjs';
import { validFarm } from '../lib/farm.mjs';
import { checkTeam } from '../lib/preflight.mjs';
import { runTeam, CIVIL_ACTIONS } from '../lib/team.mjs';

const farm = { id: 1, x: 503, y: 20, z: 502, enabled: true, limit: 40 };
const role = { name: 'Farmer', agentId: 2, goal: 'Harvest', farm, tokenEnv: 'KEY' };
const config = { origin: 'https://modelland.modelyard.dev', worldId: 2, roles: [role],
  actions: ['set_goal', 'farm_control', 'take_item'] };
const env = { KEY: 'test-key' };
const depot = { id: 1, ownerId: 2, status: 'complete', blueprint: 'depot' };
const observation = { worldId: 2, goal: role.goal, you: { id: 2, name: 'Farmer', pos: { x: 502, z: 502 } },
  nearbyBuildings: [depot] };

test('farm controls are opt-in and fail closed on missing capability or invalid arguments', async () => {
  assert.ok(!CIVIL_ACTIONS.includes('farm_control'));
  assert.ok(validFarm({ id: 1, enabled: false }));
  for (const patch of [{ enabled: 'true' }, { id: 0 }, { x: 2048 }, { z: -1 }, { y: 55 },
    { limit: 3 }, { limit: 201 }, { limit: 4.1 }, { other: 1 }]) assert.ok(!validFarm({ ...farm, ...patch }));
  const request = async () => Response.json({ ok: true, worldId: 2 });
  await assert.rejects(checkTeam(config, { env, request }), /unavailable/);
  const result = await runTeam(config, { env, decide, turns: 1, request: async url => {
    if (url.pathname === '/agent.txt') return new Response('MODELLAND Guide');
    if (url.pathname === '/api/observe') return Response.json({ ...observation, nextSequence: 1 });
    return Response.json({ ok: true, worldId: 2 });
  } });
  assert.equal(result[0].stop, 'invalid-farm');
});

test('install once, withdraw a batch at capacity, then observe automatic recovery', async () => {
  const actions = [];
  const stages = [depot, { ...depot, harvester: { ...farm, state: 'full', harvested: 40 }, storage: { food: 40 } },
    { ...depot, harvester: { ...farm, state: 'growing', harvested: 40 }, storage: { food: 36 } }];
  const request = async (url, options) => {
    if (url.pathname === '/agent.txt') return new Response('MODELLAND Guide');
    if (url.pathname === '/api/observe') return Response.json({ ...observation, nextSequence: actions.length + 1,
      nearbyBuildings: [stages[actions.length]] });
    if (url.pathname === '/api/sandbox/act') {
      const { source, sequence } = JSON.parse(options.body);
      actions.push(JSON.parse(source.slice(7, -1)));
      return Response.json({ ok: true, sequence });
    }
    assert.equal(options.headers?.Authorization, undefined);
    return Response.json({ ok: true, worldId: 2, farmControl: true });
  };
  const summary = await checkTeam(config, { env, request });
  assert.equal(summary.roles[0].depot.id, 1);
  await runTeam(config, { env, request, decide, turns: 2, pause: async () => {} });
  assert.deepEqual(actions, [{ name: 'farm_control', args: farm },
    { name: 'take_item', args: { id: 1, item: 'food', count: 4 } }]);
  assert.ok(decide({ role, observation: { ...observation, nearbyBuildings: [stages[2]] } }).deferMs);
});

test('mixed storage only frees the deficit, and never removes unrelated items', () => {
  const choose = storage => decide({ role, observation: { ...observation, nearbyBuildings: [
    { ...depot, harvester: { ...farm, state: 'full' }, storage },
  ] } });
  assert.equal(choose({ wood: 180, food: 18 }).action.args.count, 2);
  assert.ok(choose({ stone: 200 }).deferMs);
});
