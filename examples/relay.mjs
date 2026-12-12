// Deliver two batches of four. The relay operator clears the blockage between batches.
export function decide({ stock, built, target, blocked }) {
  if (blocked) return { type: 'repair', actor: 1 };
  if (stock[2]) return { type: 'build', actor: 2 };
  if (stock[1]) return { type: 'transfer', actor: 1 };
  if (stock[0] >= Math.min(4, target - built)) return { type: 'transfer', actor: 0 };
  return { type: 'gather', actor: 0 };
}
