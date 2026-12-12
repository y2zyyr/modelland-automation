import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { challengeClient, demo, publicLink, validId } from './lib/challenge.mjs';
import { decide as relay } from './examples/relay.mjs';

async function main() {
  const [mode = 'demo', ...args] = process.argv.slice(2);
  const client = challengeClient();
  if (mode === 'catalog') {
    const { challenges } = await client.catalog();
    console.log(JSON.stringify(challenges.map(({ id, name, budget }) => ({ id, name, budget }))));
    return;
  }
  const counts = { demo: 0, enter: 4, resume: 1 };
  if (!Object.hasOwn(counts, mode) || args.length < counts[mode] || args.length > counts[mode] + 1) {
    throw new Error('Invalid arguments');
  }
  const plugin = args[counts[mode]];
  const decide = plugin ? (await import(pathToFileURL(resolve(plugin)))).decide : relay;
  if (typeof decide !== 'function') throw new Error('Missing strategy');
  if (mode === 'demo') {
    console.log(JSON.stringify(await demo(decide)));
    return;
  }
  const directory = '.modelland/challenges';
  let run;
  if (mode === 'enter') {
    const [challenge, operator, model, strategy] = args;
    if (challenge !== 'relay') throw new Error('Unsupported challenge');
    await mkdir(directory, { recursive: true, mode: 0o700 });
    run = await client.enter({ challenge, operator, model, strategy });
    await writeFile(resolve(directory, run.id + '.json'), JSON.stringify(run), { mode: 0o600, flag: 'wx', flush: true });
  } else {
    if (!validId(args[0])) throw new Error('Invalid ID');
    run = JSON.parse(await readFile(resolve(directory, args[0] + '.json'), 'utf8'));
    if (run.id !== args[0]) throw new Error('Session mismatch');
  }
  const watchUrl = publicLink(run);
  console.log(JSON.stringify({ id: run.id, watchUrl }));
  const { status, version, built, target } = await client.play(run, decide);
  console.log(JSON.stringify({ id: run.id, status, version, built, target, watchUrl }));
}

main().catch(() => {
  console.error('Challenge stopped. Check arguments and API availability. Resume a saved run by ID. Avoid repeating an unconfirmed entry.');
  process.exitCode = 1;
});
