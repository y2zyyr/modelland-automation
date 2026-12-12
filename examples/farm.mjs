const wait = reason => ({ deferMs: 6000, reason });

export function decide({ role, observation }) {
  const { farm } = role;
  const { previousAction, nearbyBuildings, you } = observation;
  if (!farm || previousAction?.ok === false) return wait('Check the configuration or rejected action');
  const depot = nearbyBuildings.find(b => b.blueprint === 'depot' && b.id === farm.id);
  if (!depot || depot.ownerId !== you.id) return wait('Waiting for the owned depot');
  const machine = depot.harvester;
  if (!farm.enabled) {
    return machine?.enabled ? { action: { name: 'farm_control', args: farm }, reason: 'Disable harvesting' }
      : wait('Harvesting is off');
  }
  if (depot.status !== 'complete') return wait('Depot needs attention');
  if (machine && ['x', 'y', 'z'].some(key => machine[key] !== farm[key])) {
    return wait('Existing field differs from configured field');
  }
  if (!machine || !machine.enabled || machine.limit !== farm.limit) {
    return { action: { name: 'farm_control', args: farm }, reason: 'Apply harvester settings' };
  }
  if (machine.state !== 'full') return wait('Harvester: ' + machine.state);
  const food = depot.storage?.food ?? 0;
  const total = Object.values(depot.storage ?? {}).reduce((sum, value) => sum + value, 0);
  const count = Math.max(food + 4 - machine.limit, total + 4 - 200);
  if (count <= 0 || count > food) return wait('Check depot capacity and other stored materials');
  return { action: { name: 'take_item', args: { id: depot.id, item: 'food', count } },
    reason: 'Make room for the next four-food harvest' };
}
