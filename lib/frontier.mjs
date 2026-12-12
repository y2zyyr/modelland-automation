import { pioneerNames, studioNames, validStudio } from './studio.mjs';
export const capabilities = new Map([
  ...pioneerNames.map(name => [name, 'pioneer']),
  ...studioNames.map(name => [name, 'studio']),
  ...['post_contract', 'accept_contract', 'deliver_contract', 'cancel_contract'].map(name => [name, 'contracts']),
  ...['plant_control', 'mine_step'].map(name => [name, 'frontier']),
  ...['install_tower_facility', 'enter_tower', 'move_tower_floor', 'leave_tower'].map(name => [name, 'towerInteriors']),
]);

const materials = ['wood', 'stone', 'food', 'dirt', 'sand'];
const positive = n => Number.isSafeInteger(n) && n > 0;
const facility = value => ['stairs', 'elevator'].includes(value);

export function validFrontier({ name, args }) {
  if (['studio', 'pioneer'].includes(capabilities.get(name))) return validStudio({ name, args });
  if (!args || typeof args !== 'object' || Array.isArray(args)) return false;
  const keys = Object.keys(args);
  if (name === 'post_contract') {
    return keys.every(key => ['item', 'count', 'rewardItem', 'rewardCount', 'durationTicks', 'worker'].includes(key))
      && materials.includes(args.item) && materials.includes(args.rewardItem)
      && [args.count, args.rewardCount, args.durationTicks].every(positive)
      && (!keys.includes('worker') || (typeof args.worker === 'string' && args.worker.trim().length > 0));
  }
  if (name === 'leave_tower') return keys.length === 0;
  if (name === 'move_tower_floor') {
    return keys.length === 2 && positive(args.floor) && args.floor <= 101 && facility(args.facility);
  }
  if (!positive(args.id)) return false;
  switch (name) {
    case 'plant_control':
      if (args.enabled === false) return keys.length === 2;
      if (keys.includes('destination') && (args.destination === args.id
          || (args.destination !== 0 && !positive(args.destination)))) return false;
      if (keys.includes('upgrade') && typeof args.upgrade !== 'boolean') return false;
      return keys.every(key => ['id', 'enabled', 'source', 'gate', 'threshold', 'interval', 'destination', 'upgrade'].includes(key))
        && args.enabled === true && ['solar', 'water'].includes(args.source)
        && ['and', 'or', 'not'].includes(args.gate) && positive(args.threshold) && args.threshold <= 200
        && Number.isInteger(args.interval) && args.interval >= 60 && args.interval <= 3600;
    case 'mine_step':
      return keys.length === 2 && ['dig', 'up', 'down', 'east', 'west', 'north', 'south', 'exit'].includes(args.op);
    case 'install_tower_facility':
      return keys.length === 2 && facility(args.facility);
    default:
      return capabilities.has(name) && keys.length === 1;
  }
}

export function industryView(building) {
  const view = {};
  if (building.mine) {
    const { dx, dz, depth, crystals, excavated, here, terrain, signal } = building.mine;
    view.mine = { dx, dz, depth, crystals, excavated, here, terrain, signal };
  }
  if (building.plant) {
    const { enabled, source, gate, threshold, interval, state, energy, output, destination, upgraded } = building.plant;
    view.plant = { enabled, source, gate, threshold, interval, state, energy, output, destination, upgraded };
  }
  return view;
}
