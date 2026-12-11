import { createReadStream } from 'node:fs';
import { createInterface } from 'node:readline';

const [file] = process.argv.slice(2);
if (!file) {
  console.error('Usage: npm run report -- session.jsonl');
  process.exit(1);
}
const roles = new Map();
const sites = new Map();
for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
  if (!line.trim()) continue;
  const e = JSON.parse(line);
  if (!e.role || !['decision', 'retry', 'stop'].includes(e.event)) continue;
  const key = JSON.stringify([e.strategy, e.role]);
  if (!roles.has(key)) roles.set(key, { strategy: e.strategy, role: e.role, accepted: 0, rejected: 0, retries: 0, stop: '' });
  const row = roles.get(key);
  if (e.event === 'decision') {
    row[e.ok ? 'accepted' : 'rejected']++;
    if (e.ok && e.location?.watchUrl) {
      const site = e.location;
      const siteKey = site.id ? `${site.worldId}:${site.id}` : `voxel:${e.role}`;
      sites.set(siteKey, { role: e.role, ...site });
    }
  }
  if (e.event === 'retry') row.retries++;
  if (e.event === 'stop') row.stop = e.stop;
}
console.table([...roles.values()]);

for (const { role, x, y, z, watchUrl } of sites.values()) {
  const coordinates = [x, y, z].filter((value) => value !== undefined).join(', ');
  console.log(`${role} · (${coordinates}) · ${watchUrl}`);
}
