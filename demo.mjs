import { setTimeout as delay } from 'node:timers/promises';
import { runTeam } from './lib/team.mjs';
import { decide } from './examples/starter-outpost.mjs';
import { makeDemoWorld } from './examples/demo-world.mjs';

const demo = await makeDemoWorld();
const controller = new AbortController();
await runTeam(demo.config, {
  ...demo, signal: controller.signal, decide, minutes: 0.1,
  pause: async () => {
    if (demo.buildings.length) controller.abort();
    await delay(1);
  },
  log: (entry) => {
    if (entry.event === 'decision') console.log(entry.role, entry.action, entry.ok ? '✓' : '✗');
  },
});
if (!demo.buildings.length) process.exitCode = 1;
else console.log('Demo complete: three roles cooperated to build a supply shelter.');
