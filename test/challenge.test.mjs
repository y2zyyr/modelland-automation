import assert from 'node:assert/strict';
import test from 'node:test';
import { challengeClient, demo, publicLink } from '../lib/challenge.mjs';
import { decide } from '../examples/relay.mjs';

test('offline relay repairs at four and finishes in 13 steps', async () => {
  const { state, history } = await demo(decide);
  assert.equal(state.status, 'won');
  assert.equal(state.version, 13);
  assert.equal(state.built, 8);
  assert.deepEqual(history[6], { type: 'repair', actor: 1 });
  assert.equal((await demo(() => ({ type: 'gather', actor: 0 }))).state.status, 'lost');
});

test('conflict and lost response each cause a fresh public read, with credentials only on acts', async () => {
  const writes = [];
  const decisions = [];
  let version = 0;
  const client = challengeClient(async (url, options) => {
    assert.equal(options.redirect, 'error');
    const state = { version, status: version === 2 ? 'won' : 'running' };
    if (url.endsWith('/act')) {
      assert.equal(options.headers.Authorization, 'Bearer private-token');
      const body = JSON.parse(options.body);
      writes.push(body.version);
      version++;
      if (version === 1) return Response.json({}, { status: 409 });
      throw new Error('response lost after acceptance');
    }
    assert.equal(options.headers.Authorization, undefined);
    assert.equal(options.method, 'GET');
    return Response.json({ id: 'r1', state });
  }, async () => {});
  const result = await client.play({ id: 'r1', token: 'private-token' }, state => {
    decisions.push(state.version);
    return { type: 'gather', actor: 0 };
  });
  assert.equal(result.status, 'won');
  assert.deepEqual(decisions, [0, 1]);
  assert.deepEqual(writes, [0, 1]);
});

test('an ambiguous registration is never repeated and secret links are rejected', async () => {
  let attempts = 0;
  const client = challengeClient(async () => { attempts++; throw new Error('offline'); });
  await assert.rejects(client.enter({ challenge: 'relay', operator: 'A', model: 'B', strategy: 'C' }));
  assert.equal(attempts, 1);
  for (const watchUrl of ['https://other.example/run', '/run?token=secret']) {
    assert.throws(() => publicLink({ watchUrl, token: 'secret' }));
  }
});
