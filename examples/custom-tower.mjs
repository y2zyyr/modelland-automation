const wait = (reason) => ({ deferMs: 1500, reason });
const act = (name, args, reason) => ({ action: { name, args }, reason });
const resources = { wood: '木头', stone: '石头' };
const materials = Object.keys(resources);
const handoffWindow = 5000;
const pausedProjects = new Map();

function pausedProject(role, tower, now) {
  const key = JSON.stringify([role.recipient, role.site.x, role.site.z]);
  const prior = pausedProjects.get(key);
  if (tower?.status !== 'paused') {
    if (prior && tower?.id === prior.id && (tower.status === 'complete' || tower.placed > prior.placed)) {
      pausedProjects.delete(key);
    }
    return null;
  }
  if (prior && prior.id === tower.id && prior.placed >= tower.placed) return prior;
  const current = { id: tower.id, placed: tower.placed, since: now, handoffs: new Map() };
  pausedProjects.set(key, current);
  return current;
}

// Lead inventory is authoritative for resuming. A teammate summary is used only to plan a handoff.
export function decide({ role, observation, team, now = Date.now() }) {
  const { site, job } = role;
  const { you, nearbyBuildings, previousAction } = observation;
  const stock = you.inventory;
  const tower = nearbyBuildings.find((record) =>
    record.blueprint === 'custom_tower' && record.x === site.x && record.z === site.z);
  const supplies = job === 'mason' || job === 'quartermaster';
  const supplyPlan = supplies ? pausedProject(role, tower, now) : null;
  const paused = tower?.status === 'paused';
  if (tower?.status === 'complete') return wait('塔楼已验收完工');
  if (!observation.goal) return act('set_goal', { text: role.goal }, '公开施工分工');
  if (you.hunger < 40 && stock.food > 0) return act('consume', { item: '食物' }, '补充体力');

  if (supplyPlan) {
    const lead = team.find((worker) => worker.name === role.recipient);
    if (!lead || lead.busy) return wait('等领工腾出背包交接');
    const missing = (item) => (tower.remainingCost[item] || 0) - (lead.inventory[item] || 0);
    const needed = materials.filter((item) => missing(item) > 0);
    if (!needed.length) return wait('领工已拿到续建所需的材料');

    const mason = job === 'quartermaster' && team.find((worker) => worker.name === role.mason);
    const eligible = needed.filter((item) => {
      const handoff = supplyPlan.handoffs.get(item);
      const awaitingStock = handoff && handoff.leadStock === (lead.inventory[item] || 0)
        && now - handoff.at < handoffWindow;
      const masonHasPriority = mason && mason.inventory[item] > 0 && now - supplyPlan.since < handoffWindow;
      return !awaitingStock && !masonHasPriority;
    });
    const item = eligible.find((key) => stock[key] > 0);
    if (item) {
      supplyPlan.handoffs.set(item, { leadStock: lead.inventory[item] || 0, at: now });
      return act('give', { to: lead.name, item: resources[item], count: Math.min(missing(item), stock[item]) },
        job === 'mason' ? '石匠优先交接余料' : '为停工工地补料');
    }
    if (job === 'mason' || !eligible.length) return wait('等队友交接余料');

    const supply = eligible[0];
    if (previousAction?.args?.item === supply && /采集到 0\//u.test(previousAction.publicOutcome || '')) {
      return wait('附近无可达料源，等新的补给');
    }
    return act('gather', { item: supply, quantity: Math.min(missing(supply), 8) }, '采集续建材料');
  }

  if (job === 'quartermaster' || (job === 'mason' && tower?.status !== 'building')) {
    return wait('等领工发起施工或报告缺料');
  }
  if (paused && materials.some((item) => (stock[item] || 0) < (tower.remainingCost[item] || 0))) {
    return wait('施工已停，等待所需材料实际到账');
  }
  const budget = tower?.nextSupply || tower?.remainingCost;
  if (!paused && budget && !materials.some((item) => stock[item] > 0 && budget[item] > 0)) {
    return wait('暂时没有当前工序可用的材料');
  }

  const args = { blueprint: 'custom_tower', ...site };
  if (tower) {
    // An existing project owns its blueprint and mode, even if the team config has changed.
    for (const key of ['layout', 'floors', 'access', 'coordination']) {
      if (tower[key] === undefined) delete args[key];
      else args[key] = tower[key];
    }
  }
  return act('build_house', args, paused ? '原图纸续建' : '开始或加入塔楼施工');
}
