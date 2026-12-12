const integer = (low, high = Number.MAX_SAFE_INTEGER) => value => Number.isSafeInteger(value) && value >= low && value <= high;
const choice = (...values) => value => values.includes(value);
const label = value => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 32 && !/[\x00-\x1f]/u.test(value);
const id = integer(1);
const amount = integer(1, 1_000_000);
const materials = ['wood', 'stone', 'dirt', 'sand', 'food'];
const cargo = choice(...materials, 'rations');
const x = integer(0, 2047);
const z = integer(0, 1023);

function layer(plan) {
  if (typeof plan !== 'string' || plan.length > 55 || !/[WGDFT]/u.test(plan)) return false;
  const rows = plan.split('/');
  return rows.length <= 7 && rows.every(row => row.length === rows[0].length && /^[WGDFT.]{1,7}$/u.test(row));
}

const schemas = {
  bank_deposit: { amount }, bank_withdraw: { amount },
  auction_open: { item: choice(...materials), count: amount, price: amount, durationTicks: integer(60, 36000) },
  auction_bid: { id, amount }, equity_trade: { side: choice('buy', 'sell'), count: amount },
  marriage_offer: { partner: label }, marriage_accept: { partner: label },
  election_run: { law: choice('savings', 'market', 'family') }, election_vote: { candidate: label },
  configure_logistics: { from: id, to: id, mode: choice('relay', 'logic', 'road', 'rail', 'ship') },
  dispatch_logistics: { id, item: cargo, count: integer(1, 40) },
  set_logistics: { id, enabled: value => typeof value === 'boolean' }, cancel_logistics: { id },
  field_scan: {}, name_landmark: { x, z, title: label }, study: {},
  research: { tech: choice('glass', 'power', 'circuit', 'lift') }, patent: { title: label },
  build_layer: { x, y: integer(1, 54), z, plan: layer },
};

export const studioNames = Object.keys(schemas);
const pioneer = {
  claim_building: { id }, release_building: { id }, pioneer_survey: {}, smelt_steel: {},
  pioneer_plot: { x: integer(0, 2046), z: integer(0, 1022) },
};
export const pioneerNames = Object.keys(pioneer);
Object.assign(schemas, pioneer);

export function validStudio({ name, args }) {
  if (!Object.hasOwn(schemas, name) || !args || Array.isArray(args) || typeof args !== 'object') return false;
  let schema = schemas[name];
  if (name === 'configure_logistics') {
    if (args.from === args.to) return false;
    if (args.mode === 'relay') schema = { ...schema, bridge: id };
    if (args.mode === 'logic') {
      if (!integer(30, 600)(args.period)) return false;
      schema = { ...schema, item: cargo, batch: integer(1, 4), period: integer(30, 600), phase: integer(0, args.period - 1) };
    }
  }
  return Object.keys(args).length === Object.keys(schema).length
    && Object.entries(schema).every(([key, check]) => Object.hasOwn(args, key) && check(args[key]));
}
