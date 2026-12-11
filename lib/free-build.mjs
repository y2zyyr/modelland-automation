export const isPlacement = name => name === 'place_block' || name === 'fill';

export function volume({ name, args }) {
  if (!isPlacement(name) || !args || !['木板', '石砖', '茅草'].includes(args.block)) return 0;
  const fill = name === 'fill';
  if (Object.keys(args).length !== (fill ? 7 : 4)) return 0;
  let cells = 1;
  for (const [axis, min, max] of [['x', 0, 2047], ['y', 1, 54], ['z', 0, 1023]]) {
    const first = args[fill ? axis + '1' : axis];
    const last = fill ? args[axis + '2'] : first;
    if (!Number.isInteger(first) || !Number.isInteger(last) || first < min || last > max || first > last) return 0;
    cells *= last - first + 1;
  }
  return cells <= 400 ? cells : 0;
}
