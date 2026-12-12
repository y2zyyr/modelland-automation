import { loadPlan } from './examples/free-build.mjs';
import { CheckError, checkTeam, frontierView, studioView, listBuildings, worldStatus } from './lib/preflight.mjs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { runTeam } from './lib/team.mjs';
import { modelDecider } from './lib/player.mjs';
import { decide as starter } from './examples/starter-outpost.mjs';

async function main() {
  const [mode, file, duration = '10'] = process.argv.slice(2);
  if (mode === '--studio') {
    console.log(JSON.stringify(await studioView(Number(file ?? 1))));
    return;
  }
  if (mode === '--frontier') {
    console.log(JSON.stringify(await frontierView(Number(file ?? 1))));
    return;
  }
  if (mode === '--status') {
    console.log(JSON.stringify(await worldStatus(Number(file ?? 1))));
    return;
  }
  if (mode === '--buildings') {
    console.log(JSON.stringify(await listBuildings(Number(file ?? 1), Number(process.argv[4] ?? 0))));
    return;
  }
  if (mode === '--exit-preview' || mode === '--exit-confirm') {
    if (!file || process.argv.length !== 4) throw new CheckError('Expected only a local team file');
    const { teamExit } = await import('./lib/dynamic.mjs');
    const config = JSON.parse(await readFile(file, 'utf8'));
    const result = await teamExit(config, {
      directory: dirname(resolve(file)), confirm: mode === '--exit-confirm',
      async ask(teamId) {
        const { createInterface } = await import('node:readline/promises');
        const terminal = createInterface({ input: process.stdin, output: process.stderr });
        try { return await terminal.question('Permanent exit across all worlds. Type EXIT ' + teamId + ': '); }
        finally { terminal.close(); }
      },
    });
    console.log(JSON.stringify(result));
    return;
  }
  const minutes = Number(duration);
  if (!['--check', '--live', '--dynamic'].includes(mode) || !file || !Number.isFinite(minutes) || minutes <= 0) {
    throw new CheckError('Usage: node cli.mjs --status [worldId] | --frontier [worldId] | --studio [worldId] | --buildings [worldId] [after] | --check file | --dynamic file [minutes] | --live file [minutes]');
  }
  const config = JSON.parse(await readFile(file, 'utf8'));
  if (mode === '--dynamic' && config.blueprintFile) throw new CheckError('Use a team strategy for dynamic mode');
  const plan = config.blueprintFile
    ? await loadPlan(resolve(dirname(file), config.blueprintFile), config)
    : null;
  const summary = mode === '--dynamic' ? null : await checkTeam(config, { sites: mode === '--check' });
  plan?.checkBounds(summary.size, summary.pioneer);
  if (mode === '--check') {
    console.log(JSON.stringify(summary));
    return;
  }
  const strategy = plan ?? (config.strategyModule
    ? (await import(pathToFileURL(resolve(dirname(file), config.strategyModule)))).decide
    : starter);
  const model = config.model && modelDecider({
    url: config.model.url, model: config.model.name,
    key: config.model.keyEnv ? process.env[config.model.keyEnv] : undefined,
  });
  const abort = new AbortController();
  let paused = false;
  process.once('SIGINT', () => abort.abort());
  process.once('SIGTERM', () => abort.abort());
  process.on('SIGUSR1', () => { paused = true; });
  process.on('SIGUSR2', () => { paused = false; });
  const run = mode === '--dynamic' ? (await import('./lib/dynamic.mjs')).runDynamic : runTeam;
  const results = await run(config, {
    directory: dirname(resolve(file)), seasonId: summary?.seasonId,
    decide: strategy, minutes, signal: abort.signal, modelDecider: model,
    log: (entry) => console.log(JSON.stringify(entry)), isPaused: () => paused,
  });
  const failures = ['check-season', 'join-unconfirmed', 'unfilled', 'invalid-room', 'role-mismatch', 'runner-error', 'invalid-placement', 'invalid-farm', 'invalid-frontier'];
  if (results.some(({ stop }) => plan ? stop !== 'plan-complete' : failures.includes(stop))) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof CheckError ? error.message : 'Could not start the team. Check the CLI arguments, configuration, strategy module and token environment variables.');
  process.exitCode = 1;
});
