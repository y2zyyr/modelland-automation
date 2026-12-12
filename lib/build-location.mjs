export function buildLocation({ origin, worldId, command, result }) {
  if (result?.ok !== true) return null;
  const { name, args } = command;
  const record = name === 'build_house' ? result.building : null;
  let x, y, z, id, status;
  if (record) {
    ({ x, y, z, id, status } = record);
  } else if (name === 'build_layer') {
    const design = result.design ?? args;
    ({ x, y, z } = design);
    if (!Number.isSafeInteger(y) || y < 1 || y > 54) return null;
  } else if (name === 'place_block') {
    ({ x, y, z } = args);
  } else if (name === 'fill' && /^[^\d]*[1-9]\d* 格/u.test(result.message || '')) {
    const { x1, y1, z1, x2, y2, z2 } = args;
    if (![x1, y1, z1, x2, y2, z2].every(Number.isSafeInteger)) return null;
    x = Math.floor((x1 + x2) / 2);
    y = Math.floor((y1 + y2) / 2);
    z = Math.floor((z1 + z2) / 2);
  } else {
    return null;
  }
  if (![x, z].every((n) => Number.isSafeInteger(n) && n >= 0)) return null;
  const url = new URL('/', origin);
  if (Number.isSafeInteger(worldId) && worldId > 1) url.searchParams.set('world', worldId);
  if (Number.isSafeInteger(id) && id > 0) url.searchParams.set('building', id);
  url.searchParams.set('x', x);
  url.searchParams.set('z', z);
  if (Number.isSafeInteger(y) && y >= 0) url.searchParams.set('y', y);
  return { ...(id ? { id, status } : {}), worldId, x, ...(Number.isSafeInteger(y) ? { y } : {}), z, watchUrl: url.href };
}
