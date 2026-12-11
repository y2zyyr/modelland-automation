import test from 'node:test';
import assert from 'node:assert/strict';
import { checkTeam } from '../lib/preflight.mjs';

const config = {
  origin: 'https://modelland.modelyard.dev', worldId: 2,
  roles: [{ name: 'Builder', agentId: 7, tokenEnv: 'TOKEN', goal: 'Tower',
    site: { x: 12, z: 34, layout: '###/#.#/#+#', floors: 2, access: 'public', coordination: 'staged' } }],
};
const env = { TOKEN: 'test-secret' };
const status = { ok: true, worldId: 2, customTower: true, towerCoordination: true };
const observation = { worldId: 2, you: { id: 7, name: 'Builder' } };

test('preflight checks credentials only on authenticated routes and encodes tower plans', async () => {
  const paths = [];
  const request = async (url, options) => {
    paths.push(url.pathname);
    assert.equal(options.method ?? 'GET', 'GET');
    assert.equal(options.redirect, 'error');
    assert.ok(!url.href.includes(env.TOKEN));
    if (url.pathname === '/api/status') {
      assert.equal(options.headers.Authorization, undefined);
      assert.equal(url.searchParams.get('world'), '2');
      return Response.json(status);
    }
    assert.equal(options.headers.Authorization, 'Bearer ' + env.TOKEN);
    if (url.pathname === '/api/observe') return Response.json(observation);
    assert.equal(url.searchParams.get('layout'), config.roles[0].site.layout);
    assert.equal(url.searchParams.get('coordination'), 'staged');
    return Response.json({ x: 12, z: 34, blockCount: 36, cost: { wood: 18, stone: 18 }, extra: env.TOKEN });
  };
  const result = await checkTeam(config, { env, request });
  assert.deepEqual(paths, ['/api/status', '/api/observe', '/api/buildings/site']);
  assert.equal(result.roles[0].site.blocks, 36);
  assert.ok(!JSON.stringify(result).includes(env.TOKEN));
});

test('wrong world, unsupported coordination and invalid credentials stop before actions', async () => {
  for (const [state, obs, reason] of [
    [status, { ...observation, worldId: 1 }, /Role 1: Check world/],
    [{ ...status, towerCoordination: false }, observation, /requires server support/],
    [status, null, /Role 1: .*HTTP 403$/],
  ]) {
    const request = async (url) => {
      if (url.pathname === '/api/status') return Response.json(state);
      assert.equal(url.pathname, '/api/observe');
      return obs ? Response.json(obs) : new Response(env.TOKEN, { status: 403 });
    };
    await assert.rejects(checkTeam(config, { env, request, sites: false }), reason);
  }
});

test('public building pages preserve the world and cursor without forwarding private fields', async () => {
  const { listBuildings } = await import('../lib/preflight.mjs');
  const page = await listBuildings(2, 9, async (url, options) => {
    assert.equal(options.headers.Authorization, undefined);
    if (url.pathname === '/api/status') return Response.json(status);
    assert.equal(url.search, '?world=2&after=9');
    return Response.json({ buildings: [{ id: 10, x: 0, z: 10, y: 3, status: 'paused', placed: 42,
      total: 78, secret: env.TOKEN }], nextAfter: 10 });
  });
  assert.equal(page.nextAfter, 10);
  assert.equal(page.buildings[0].placed, 42);
  assert.match(page.buildings[0].watchUrl, /world=2&building=10&x=0/);
  assert.ok(!JSON.stringify(page).includes(env.TOKEN));
});
