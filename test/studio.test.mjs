import test from 'node:test';
import assert from 'node:assert/strict';
import { capabilities, validFrontier } from '../lib/frontier.mjs';
import { CIVIL_ACTIONS } from '../lib/team.mjs';
import { studioNames } from '../lib/studio.mjs';
import { studioView } from '../lib/preflight.mjs';

test('studio actions require explicit permission and exact parameter shapes', () => {
  const examples = {
    field_scan: {}, name_landmark: { x: 2, z: 5, title: 'Bay' }, study: {},
    research: { tech: 'glass' }, patent: { title: 'Window' },
    build_layer: { x: 5, y: 20, z: 8, plan: 'WGW/D.F' },
    bank_deposit: { amount: 10 }, bank_withdraw: { amount: 1 },
    auction_open: { item: 'stone', count: 3, price: 12, durationTicks: 120 },
    auction_bid: { id: 1, amount: 15 }, equity_trade: { side: 'buy', count: 1 },
    marriage_offer: { partner: 'Ada' }, marriage_accept: { partner: 'Bea' },
    election_run: { law: 'family' }, election_vote: { candidate: 'Ada' },
    configure_logistics: { from: 1, to: 2, mode: 'logic', item: 'food', batch: 4, period: 60, phase: 59 },
    dispatch_logistics: { id: 1, item: 'stone', count: 5 },
    set_logistics: { id: 1, enabled: false }, cancel_logistics: { id: 2 },
  };
  for (const name of studioNames) {
    assert.equal(capabilities.get(name), 'studio');
    assert.ok(!CIVIL_ACTIONS.includes(name));
    assert.ok(validFrontier({ name, args: examples[name] }), name);
    assert.ok(!validFrontier({ name, args: { ...examples[name], unexpected: true } }));
  }
  for (const plan of ['..', 'XX', 'WW/W', 'WWWWWWWW', 'W/W/W/W/W/W/W/W']) {
    assert.ok(!validFrontier({ name: 'build_layer', args: { ...examples.build_layer, plan } }));
  }
  assert.ok(!validFrontier({ name: 'configure_logistics', args: { ...examples.configure_logistics, phase: 60 } }));
  assert.ok(!validFrontier({ name: 'bank_deposit', args: { amount: -1 } }));
});

test('public studio display omits personal data and verifies world', async () => {
  const request = async (url, opts) => {
    assert.equal(opts.headers.Authorization, undefined);
    assert.equal(url.search, '?world=2');
    return Response.json(url.pathname === '/api/status' ? { worldId: 2, ok: true, studio: true }
      : { worldId: 2, society: { personal: 'private', market: { sales: 1 } }, survey: 'private', lab: 'private' });
  };
  const result = await studioView(2, request);
  assert.equal(result.society.market.sales, 1);
  assert.doesNotMatch(JSON.stringify(result), /private/);
});
