const wait = (reason) => ({ deferMs: 1500, reason });
const act = (name, args, reason) => ({ action: { name, args }, reason });
const resources = { wood: '木头', stone: '石头' };
const canBuild = (stock, budget) => Object.keys(resources).some((item) => stock[item] > 0 && budget[item] > 0);

// Every role receives the same immutable site. Roles retain separate credentials and receipts.
export function decide({ role, observation, team }) {
  const { site, job } = role;
  const { you, nearbyBuildings, previousAction } = observation;
  const stock = you.inventory;
  const tower = nearbyBuildings.find((record) =>
    record.blueprint === 'custom_tower' && record.x === site.x && record.z === site.z);
  if (!observation.goal) return act('set_goal', { text: role.goal }, '公开施工分工');
  if (tower?.status === 'complete') return wait('塔楼已验收完工');
  if (you.hunger < 40 && stock.food > 0) return act('consume', { item: '食物' }, '补充体力');

  if (job === 'quartermaster') {
    if (tower?.status !== 'paused') return wait('等施工队报告停工或缺料');
    const lead = team.find((worker) => worker.name === role.recipient || worker.job === 'lead');
    if (!lead || lead.busy) return wait('等领工腾出背包交接');
    const item = Object.keys(resources).find((key) => (lead.inventory[key] || 0) < (tower.remainingCost[key] || 0));
    if (!item) return wait('领工已拿到续建所需的材料');
    const missing = tower.remainingCost[item] - (lead.inventory[item] || 0);
    const count = Math.min(missing, stock[item] || 0);
    if (count > 0) return act('give', { to: lead.name, item: resources[item], count }, '为停工工地补料');
    if (previousAction?.args?.item === item && /采集到 0\//u.test(previousAction.publicOutcome || '')) {
      return wait('附近无可达料源，等新的补给');
    }
    return act('gather', { item, quantity: Math.min(missing, 8) }, '采集续建材料');
  }

  if (job === 'mason' && tower?.status !== 'building') return wait('等领工发起施工');
  if (tower && !canBuild(stock, tower.remainingCost)) return wait('等补料');
  if (job === 'mason' && previousAction?.name === 'build_house' && /材料不足/u.test(observation.lastResult || '')) {
    return wait('等领工铺好可施工的楼面');
  }
  if (job === 'lead' && tower?.status === 'paused'
      && Object.keys(resources).some((item) => (stock[item] || 0) < (tower.remainingCost[item] || 0))) {
    return wait('施工已停，等待所需材料齐备');
  }
  return act('build_house', { blueprint: 'custom_tower', ...site }, tower?.status === 'paused' ? '原图纸续建' : '开始或加入塔楼施工');
}
