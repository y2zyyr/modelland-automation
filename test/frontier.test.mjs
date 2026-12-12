import test from 'node:test';
import assert from 'node:assert/strict';
import { capabilities, industryView, validFrontier } from '../lib/frontier.mjs';
import { checkTeam, frontierView } from '../lib/preflight.mjs';
import { CIVIL_ACTIONS, runTeam } from '../lib/team.mjs';

const config = {
  origin: 'https://modelland.modelyard.dev', worldId: 2,
  roles: [{ name: 'Courier', agentId: 1, tokenEnv: 'KEY', goal: 'Deliver stone' }],
  actions: ['set_goal', 'accept_contract'],
};
const env = { KEY: 'fixture' };
const status = { ok: true, worldId: 2, contracts: true, frontier: true };
const offer = { item: 'stone', count: 3, rewardItem: 'food', rewardCount: 2, durationTicks: 600 };

test('frontier controls require explicit permissions and well-formed actions', () => {
  for (const action of capabilities.keys()) assert.ok(!CIVIL_ACTIONS.includes(action));
  const valid = (name, args) => validFrontier({ name, args });
  assert.ok(valid('post_contract', offer));
  assert.ok(!valid('post_contract', { ...offer, rewardCount: -2 }));
  assert.ok(!valid('post_contract', { ...offer, item: 'constructor' }));
  assert.ok(!valid('deliver_contract', { id: 0 }));
  assert.ok(valid('mine_step', { id: 1, op: 'exit' }));
  assert.ok(!valid('mine_step', { id: 1, op: 'teleport' }));
  const plant = { id: 1, enabled: true, source: 'solar', gate: 'and', threshold: 2, interval: 60 };
  assert.ok(valid('plant_control', plant));
  assert.ok(!valid('plant_control', { ...plant, interval: 59 }));
  assert.ok(valid('move_tower_floor', { floor: 2, facility: 'stairs' }));
  assert.ok(!valid('move_tower_floor', { floor: 102, facility: 'elevator' }));
});

test('public view scopes by world and checks capabilities before running', async () => {
  const request = async (url, options) => {
    assert.equal(url.search, '?world=2');
    assert.equal(options.headers.Authorization, undefined);
    return Response.json(url.pathname === '/api/status' ? status : { season: 'spring', private: 'hidden' });
  };
  const result = await frontierView(2, request);
  assert.equal(result.season, 'spring');
  assert.ok(!('private' in result));
  await assert.rejects(checkTeam(config, { env, request: async () => Response.json({ ...status, contracts: false }) }),
    /accept_contract unavailable/);
});

test('runner forwards observed contracts and submits only the selected id', async () => {
  const requests = [];
  const request = async (url, options) => {
    if (url.pathname === '/agent.txt') return new Response('MODELLAND Guide');
    if (url.pathname === '/api/status') return Response.json(status);
    if (url.pathname === '/api/observe') return Response.json({
      worldId: 2, nextSequence: 11, goal: 'Deliver stone', contracts: [{ ...offer, id: 8 }],
      you: { id: 1, name: 'Courier', pos: { x: 0, z: 2 } },
    });
    if (url.pathname === '/api/sandbox/act') requests.push(JSON.parse(options.body));
    return Response.json({ ok: true });
  };
  const decide = ({ observation }) => ({
    action: { name: 'accept_contract', args: { id: observation.contracts[0].id } },
  });
  await runTeam(config, { env, request, decide, turns: 1, pause: async () => {} });
  assert.deepEqual(requests, [{ sequence: 11, source: 'return {"name":"accept_contract","args":{"id":8}};' }]);
});

test('plant routing and upgrade require explicit, valid optional parameters', () => {
  const base = { id: 1, enabled: true, source: 'water', gate: 'or', threshold: 12, interval: 120 };
  const valid = patch => validFrontier({ name: 'plant_control', args: { ...base, ...patch } });
  assert.ok(valid({ destination: 2, upgrade: true }));
  assert.ok(valid({ destination: 0 }));
  assert.ok(valid({ upgrade: false }));
  for (const destination of [1, -1, 0.5, '2', null]) assert.ok(!valid({ destination }));
  assert.ok(!valid({ upgrade: 'true' }));
  assert.ok(!valid({ unexpected: 3 }));
  assert.ok(!valid({ threshold: undefined, upgrade: true }));
});

test('building summaries retain mining clues and routing while omitting unrelated fields', () => {
  const summary = industryView({
    mine: { terrain: 'test', signal: 0, dug: { private: true } },
    plant: { destination: 0, energy: 35, private: true },
  });
  assert.equal(summary.mine.signal, 0);
  assert.equal(summary.mine.terrain, 'test');
  assert.equal(summary.plant.destination, 0);
  assert.equal(summary.plant.energy, 35);
  assert.ok(!JSON.stringify(summary).includes('private'));
  assert.deepEqual(industryView({}), {});
});
