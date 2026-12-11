import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { runTeam, validateTeam } from '../lib/team.mjs';
import { decide } from '../examples/starter-outpost.mjs';
import { makeDemoWorld } from '../examples/demo-world.mjs';

test('three roles gather, relay supplies and complete one shelter', async () => {
  const demo = await makeDemoWorld();
  const abort = new AbortController();
  const entries = [];
  await runTeam(demo.config, {
    ...demo, decide, minutes: 0.05, signal: abort.signal, log: (e) => entries.push(e),
    pause: async () => { if (demo.buildings.length) abort.abort(); await delay(1); },
  });
  assert.equal(demo.buildings.length, 1);
  assert.ok(demo.trace.some((e) => e.name === 'give' && e.role === '采集员' && e.args.to === '运输员'));
  assert.ok(demo.trace.some((e) => e.name === 'give' && e.role === '运输员' && e.args.to === '工兵'));
  assert.ok(!JSON.stringify(entries).includes('demo-role-'));
});

test('rejects duplicate tokens and a non-game origin before making a request', async () => {
  const { config, env } = await makeDemoWorld();
  assert.throws(() => validateTeam({ ...config, origin: 'https://example.org' }, env), /official/);
  const tokenEnv = config.roles[0].tokenEnv;
  assert.throws(() => validateTeam({ ...config, roles: [config.roles[0], { ...config.roles[1], tokenEnv }] }, env), /distinct/);
});

test('resends the identical sandbox request after a temporary failure', async () => {
  const demo = await makeDemoWorld();
  const bodies = [];
  await runTeam({ ...demo.config, roles: demo.config.roles.slice(0, 1) }, {
    env: demo.env, decide, turns: 1, minutes: 0.05, pause: () => delay(1),
    request: (url, opts) => {
      if (url.pathname === '/api/sandbox/act' && bodies.push(opts.body) === 1) return new Response('', { status: 503 });
      return demo.request(url, opts);
    },
  });
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0], bodies[1]);
  assert.equal(demo.trace.length, 1);
});
