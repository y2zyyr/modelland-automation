import { readFile } from 'node:fs/promises';
import { volume } from '../lib/free-build.mjs';

export async function loadPlan(file, config) {
  const plan = JSON.parse(await readFile(file, 'utf8'));
  if (!Array.isArray(config.actions) || config.roles.length !== 1 || config.strategyModule || plan.world !== config.worldId
      || !Array.isArray(plan.actions) || !plan.actions.length) {
    throw new Error('Provide one builder, a matching world and a nonempty plan');
  }
  for (const action of plan.actions) {
    if (!action || !config.actions?.includes(action.name) || !volume(action)) {
      throw new Error('Invalid or unauthorized placement');
    }
  }

  let index = 0;
  let lastSequence = null;
  function decide({ observation }) {
    const receipt = observation.previousAction;
    if (receipt && receipt.sequence !== lastSequence) {
      if (!receipt.ok) return { stop: 'plan-rejected' };
      if (receipt.name === 'fill') {
        const placed = /^填好了\s*(\d+)\s*格/u.exec(receipt.message);
        if (Number(placed?.[1]) !== volume(plan.actions[index])) return { stop: 'plan-incomplete' };
      }
      if (receipt.name !== 'set_goal') index++;
      lastSequence = receipt.sequence;
    }
    if (index === plan.actions.length) return { stop: 'plan-complete' };
    const { name, args } = plan.actions[index];
    return { action: { name, args }, reason: `Blueprint step ${index + 1}/${plan.actions.length}` };
  }
  decide.checkBounds = (size, pioneer = false) => {
    if (!pioneer && plan.actions.some(a => a.name === 'build_layer' && a.args.plan.includes('T'))) {
      throw new Error('Steel layers require pioneer support');
    }
    if (!size || plan.actions.some(({ name, args }) => {
      if (name === 'build_layer') {
        const rows = args.plan.split('/');
        return args.x + rows[0].length > size.x || args.z + rows.length > size.z;
      }
      return (name === 'fill' ? args.x2 : args.x) >= size.x || (name === 'fill' ? args.z2 : args.z) >= size.z;
    })) {
      throw new Error('Check the target world dimensions and blueprint coordinates');
    }
  };
  return decide;
}
