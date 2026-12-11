import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide } from '../examples/custom-tower.mjs';

function scenario(id, coordination) {
  const site = { x: 500 + id, z: 501, floors: 3, layout: '_##_/#..#/#+##', access: 'public' };
  if (coordination) site.coordination = coordination;
  const tower = {
    id, x: site.x, z: site.z, floors: 2, layout: '###/#.#/#+#', access: 'nation',
    blueprint: 'custom_tower', status: 'paused', placed: 42, total: 78,
    remainingCost: { wood: 18, stone: 18 },
  };
  const lead = { name: 'Lead', inventory: { wood: 18 }, busy: false };
  const mason = { name: 'Mason', inventory: { stone: 18 }, busy: false };
  const roles = {
    lead: { name: lead.name, site, job: 'lead' },
    mason: { name: mason.name, site, job: 'mason', recipient: lead.name },
    quartermaster: { name: 'Supply', site, job: 'quartermaster', recipient: lead.name, mason: mason.name },
  };
  return {
    site, tower, lead, mason,
    choose(job, inventory, { now = 10000, stockView = [lead, mason], buildings = [tower] } = {}) {
      return decide({
        role: roles[job], now, team: stockView,
        observation: { goal: 'Finish the tower', you: { inventory, hunger: 100 }, nearbyBuildings: buildings },
      });
    },
  };
}

test('at 42/78 the mason hands off stone before the lead resumes the same tower', () => {
  const { choose, lead, mason, tower, site } = scenario(1, 'staged');
  assert.ok(choose('lead', lead.inventory).deferMs);
  assert.ok(choose('quartermaster', { stone: 18 }).deferMs);
  assert.deepEqual(choose('mason', mason.inventory).action,
    { name: 'give', args: { to: lead.name, item: '石头', count: 18 } });
  assert.ok(choose('lead', { wood: 18, stone: 8 }).deferMs);
  lead.inventory.stone = 18;
  assert.deepEqual(choose('lead', lead.inventory).action,
    { name: 'build_house', args: { blueprint: 'custom_tower', x: site.x, z: site.z,
      floors: tower.floors, layout: tower.layout, access: tower.access } });
  tower.status = 'complete';
  for (const role of ['lead', 'mason', 'quartermaster']) assert.ok(choose(role, {}).deferMs);
});

test('quartermaster covers an offline mason or takes over after a short wait', () => {
  const { choose, lead, mason } = scenario(2);
  assert.ok(choose('quartermaster', { stone: 18 }, { stockView: [lead, mason] }).deferMs);
  assert.deepEqual(choose('quartermaster', { stone: 5 }, { now: 15000 }).action?.args,
    { to: lead.name, item: '石头', count: 5 });

  const other = scenario(3);
  assert.deepEqual(other.choose('quartermaster', {}, { stockView: [other.lead] }).action,
    { name: 'gather', args: { item: 'stone', quantity: 8 } });
});

test('same inventory snapshot does not trigger repeated or overlapping handoffs', () => {
  const { choose, lead, mason, tower } = scenario(4);
  assert.ok(choose('quartermaster', { stone: 18 }).deferMs);
  assert.equal(choose('mason', mason.inventory, { now: 14500 }).action.name, 'give');
  const stale = { ...tower, status: 'building', placed: 41 };
  assert.ok(choose('quartermaster', { stone: 18 }, { now: 14550, buildings: [stale] }).deferMs);
  assert.ok(choose('mason', mason.inventory, { now: 14600 }).deferMs);
  assert.ok(choose('quartermaster', { stone: 18 }, { now: 15001 }).deferMs);
  lead.inventory.stone = 12;
  assert.equal(choose('quartermaster', { stone: 18 }, { now: 15100 }).action.args.count, 6);
});

test('new staged towers opt in and existing staged towers retain their mode', () => {
  const { choose, site, tower, lead } = scenario(5, 'staged');
  const fresh = choose('lead', lead.inventory, { buildings: [] }).action;
  assert.deepEqual(fresh.args, { blueprint: 'custom_tower', ...site });
  tower.coordination = 'staged';
  const resumed = choose('lead', { wood: 18, stone: 18 }).action;
  assert.equal(resumed.args.coordination, 'staged');
  assert.equal(resumed.args.layout, tower.layout);
});
