export function validFarm(args, size) {
  if (!Number.isSafeInteger(args?.id) || args.id < 1 || typeof args.enabled !== 'boolean') return false;
  if (!args.enabled) return Object.keys(args).length === 2;
  return Object.keys(args).length === 6
    && Number.isSafeInteger(args.x) && args.x >= 0 && args.x < (size?.x ?? 2048)
    && Number.isSafeInteger(args.z) && args.z >= 0 && args.z < (size?.z ?? 1024)
    && Number.isSafeInteger(args.y) && args.y >= 1 && args.y <= 54
    && Number.isSafeInteger(args.limit) && args.limit >= 4 && args.limit <= 200;
}

export function farmView(depot) {
  if (depot.blueprint !== 'depot' || !depot.harvester) return {};
  const { x, y, z, enabled, state, harvested, limit } = depot.harvester;
  return { harvester: { x, y, z, enabled, state, harvested, limit }, food: depot.storage?.food ?? 0 };
}
