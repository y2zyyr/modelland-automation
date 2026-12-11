const act = (name, args, reason) => ({ action: { name, args }, reason });
const rest = (reason) => ({ deferMs: 3000, reason });
const WOOD = 8;

export function decide({ role, observation, team }) {
  const { you, previousAction, nearbyBuildings } = observation;
  const stock = you.inventory || {};
  if (!observation.goal) return act('set_goal', { text: role.goal }, '记录岗位目标');
  if (you.hunger < 45) {
    if (stock.food > 0) return act('consume', { item: '食物' }, '补充口粮');
    return act('gather', { item: 'food', quantity: 3 }, '缺少口粮');
  }
  if (you.energy < 28) return act('rest', {}, '恢复精力');
  if (team.some((member) => member.outpostComplete)) return rest('补给营棚已完工');
  // A rejected transfer may mean the recipient is out of range or currently unavailable.
  if (previousAction?.ok === false && ['give', 'build_house'].includes(previousAction.name)) {
    return rest('上次行动被拒绝，等待调整位置或配置');
  }
  if (role.job === 'woodcutter') {
    const courier = team.find(({ name }) => name === role.recipient);
    if (!courier) return rest('等待运输员在线');
    if (courier.inventory.wood >= WOOD) return rest('运输员木料充足');
    if (!stock.wood) return act('gather', { item: 'wood', quantity: 4 }, '采集营棚所需木料');
    return act('give', { to: courier.name, item: '木头', count: Math.min(stock.wood, WOOD - (courier.inventory.wood || 0)) }, '交给运输员');
  }
  if (role.job === 'courier') {
    const builder = team.find(({ name }) => name === role.recipient);
    if (!builder || builder.busy || !stock.wood || builder.inventory.wood >= WOOD) return rest('等待可交付的材料或工兵');
    return act('give', { to: builder.name, item: '木头', count: Math.min(stock.wood, WOOD - (builder.inventory.wood || 0)) }, '给工兵补料');
  }
  if (role.job === 'builder') {
    const { x, z } = role.site;
    if (nearbyBuildings.some((b) => b.blueprint === 'shelter' && b.x === x && b.z === z && b.status === 'complete')) {
      return rest('补给营棚已完工');
    }
    if ((stock.wood || 0) < WOOD) return rest('等待队友送来木料');
    return act('build_house', { blueprint: 'shelter', x, z }, '开工建设补给营棚');
  }
  return rest('等待玩家配置岗位');
}
