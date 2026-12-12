import test from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { runDynamic, teamExit } from '../lib/dynamic.mjs';
import { validFrontier, capabilities } from '../lib/frontier.mjs';
import { CIVIL_ACTIONS, runTeam } from '../lib/team.mjs';
import { loadPlan } from '../examples/free-build.mjs';
import { checkTeam } from '../lib/preflight.mjs';

const team = { origin: 'http://127.0.0.1:18765', worldId: 2,
  roles: [{ name: 'Ada', job: 'builder', goal: 'Build' }] };
const env = { MODELLAND_TEAM_TOKEN: 'private-team' };
const decide = () => ({ deferMs: 2000 });
const status = { ok: true, worldId: 2, studio: true, size: { x: 1024, z: 1024 } };
const json = (body, code = 200) => Response.json(body, { status: code });
async function folder(t) {
  const dir = await mkdtemp(join(tmpdir(), 'pioneer-team-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('pioneer actions need explicit permission, validated inputs and a live flag', async t => {
  for (const [name, args] of Object.entries({
    claim_building: { id: 2 }, release_building: { id: 2 }, pioneer_survey: {},
    pioneer_plot: { x: 20, z: 4 }, smelt_steel: {},
  })) {
    assert.equal(capabilities.get(name), 'pioneer');
    assert.ok(!CIVIL_ACTIONS.includes(name));
    assert.ok(validFrontier({ name, args }));
    assert.ok(!validFrontier({ name, args: { ...args, pioneer: true } }));
  }
  assert.ok(!validFrontier({ name: 'pioneer_plot', args: { x: 2047, z: 0 } }));
  assert.ok(!validFrontier({ name: 'release_building', args: { id: -1 } }));
  const config = { ...team, actions: ['set_goal', 'build_layer', 'smelt_steel'],
    roles: [{ ...team.roles[0], agentId: 1, tokenEnv: 'TOKEN' }] };
  const file = join(await folder(t), 'plan.json');
  const layer = { name: 'build_layer', args: { x: 4, y: 5, z: 6, plan: 'TT/W.' } };
  await writeFile(file, JSON.stringify({ world: 2, actions: [layer] }));
  const plan = await loadPlan(file, config);
  assert.throws(() => plan.checkBounds(status.size), /Steel/);
  plan.checkBounds(status.size, true);
  await assert.rejects(checkTeam(config, { env: { TOKEN: 't' }, request: async () => json(status) }), /unavailable/);
  for (const pioneer of [false, true]) {
    const sent = [];
    const request = async (url, opts) => {
      if (url.pathname === '/agent.txt') return new Response('MODELLAND test');
      if (url.pathname === '/api/status') return json({ ...status, pioneer });
      if (url.pathname === '/api/observe') return json({ worldId: 2, nextSequence: 1, goal: 'Build',
        you: { id: 1, name: 'Ada', pos: { x: 4, z: 6 } } });
      if (url.pathname === '/api/sandbox/act') sent.push(JSON.parse(opts.body));
      return json({ ok: true, sequence: 1 });
    };
    await runTeam(config, { env: { TOKEN: 't' }, request, decide: () => ({ action: layer }), turns: 1, pause: async () => {} });
    assert.equal(sent.length, Number(pioneer));
    if (pioneer) assert.doesNotMatch(sent[0].source, /pioneer/);
  }
});

for (const source of ['observe', 'join']) {
  test('team retirement via ' + source + ' prevents replacement and survives restart', async t => {
    const directory = await folder(t);
    let joins = 0;
    let requests = 0;
    const request = async url => {
      requests++;
      if (url.pathname === '/api/status') return json(status);
      if (url.pathname === '/agent.txt') return new Response('MODELLAND test');
      if (url.pathname === '/api/join') {
        joins++;
        if (source === 'join') return json({ retired: true }, 410);
        return json({ worldId: 2, agentId: 1, name: 'Ada', token: 'private-person', teamToken: env.MODELLAND_TEAM_TOKEN });
      }
      return json({ retired: true, dead: true });
    };
    const run = () => runDynamic(team, { directory, request, env, decide, minutes: 0.01,
      pause: () => new Promise(resolve => setTimeout(resolve, 2)) });
    assert.equal((await run())[0].stop, 'retired');
    const before = requests;
    assert.equal((await run())[0].stop, 'retired');
    assert.equal(requests, before);
    assert.equal(joins, 1);
    assert.ok(JSON.parse(await readFile(join(directory, '.modelland/roster.json'))).retired);
  });
}

test('explicit exit requires a fresh preview and matching confirmation, with no credentials printed', async t => {
  const directory = await folder(t);
  const calls = [];
  const preview = { teamId: 'team1', members: [{ name: 'Ada', agentId: 1, worldId: 2 }],
    count: 1, expires: Date.now() + 300000, confirmation: 'a'.repeat(64) };
  const request = async (url, opts) => {
    calls.push(url.pathname);
    assert.equal(opts.redirect, 'error');
    const body = JSON.parse(opts.body);
    assert.equal(body.teamToken, env.MODELLAND_TEAM_TOKEN);
    if (url.pathname.endsWith('-preview')) return json(preview);
    assert.equal(body.confirm, 'EXIT team1');
    assert.equal(body.confirmation, preview.confirmation);
    assert.equal(body.expires, preview.expires);
    return json({ retired: true });
  };
  const exit = (confirm, answer) => teamExit(team, { directory, env, request, confirm, ask: async () => answer });
  await assert.rejects(exit(true, 'EXIT team1'), /preview/);
  const shown = await exit(false);
  assert.equal(shown.count, 1);
  assert.doesNotMatch(JSON.stringify(shown), /private|confirmation/);
  await assert.rejects(exit(true, 'EXIT wrong'), /not confirmed/);
  assert.deepEqual(calls, ['/api/team/exit-preview']);
  assert.ok((await exit(true, 'EXIT team1')).retired);
  assert.ok((await exit(false)).retired);
  assert.equal(calls.length, 2);
});

test('lost exit acknowledgement blocks restart until another preview resolves it', async t => {
  const directory = await folder(t);
  const request = async url => {
    if (url.pathname.endsWith('-preview')) return json({ teamId: 't', count: 0, members: [],
      confirmation: 'b'.repeat(64), expires: Date.now() + 300000 });
    throw new Error('offline');
  };
  await teamExit(team, { directory, env, request });
  await assert.rejects(teamExit(team, { directory, env, request, confirm: true, ask: async () => 'EXIT t' }));
  await assert.rejects(runDynamic(team, { directory, env, request, decide }), /uncertain/);
  const result = await teamExit(team, { directory, env, request: async () => json({ retired: true, alreadyClosed: true }) });
  assert.ok(result.retired);
});

test('CLI accepts confirmation on stdin and keeps team credentials off stdout and stderr', async t => {
  const { createServer } = await import('node:http');
  const { once } = await import('node:events');
  const { spawn } = await import('node:child_process');
  const directory = await folder(t);
  const file = join(directory, 'team.json');
  const server = createServer(async (req, res) => {
    let data = '';
    for await (const chunk of req) data += chunk;
    const body = JSON.parse(data);
    if (body.teamToken !== env.MODELLAND_TEAM_TOKEN) return res.writeHead(401).end();
    if (req.url === '/api/team/exit-preview') {
      return res.end(JSON.stringify({ teamId: 'team1', count: 1, expires: Date.now() + 300000,
        confirmation: 'f'.repeat(64), members: [{ worldId: 2, agentId: 1, name: 'Ada' }] }));
    }
    res.end(JSON.stringify({ retired: body.confirm === 'EXIT team1' && body.confirmation === 'f'.repeat(64) }));
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  await writeFile(file, JSON.stringify({ ...team, origin: 'http://127.0.0.1:' + server.address().port }));
  for (const mode of ['--exit-preview', '--exit-confirm']) {
    const child = spawn(process.execPath, ['cli.mjs', mode, file], { env: { ...process.env, ...env } });
    let stdout = '', stderr = '';
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.stdin.end(mode === '--exit-confirm' ? 'EXIT team1\n' : '');
    const [code] = await once(child, 'close');
    assert.equal(code, 0, stderr);
    assert.doesNotMatch(stdout + stderr, /private-team|f{64}/);
    assert.ok(mode === '--exit-confirm' ? JSON.parse(stdout).retired : JSON.parse(stdout).count === 1);
  }
});
