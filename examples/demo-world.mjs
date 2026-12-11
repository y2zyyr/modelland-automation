import { readFile } from 'node:fs/promises';

export async function makeDemoWorld() {
  const config = JSON.parse(await readFile(new URL('./team.json', import.meta.url), 'utf8'));
  config.origin = 'http://127.0.0.1:5215';
  const agents = new Map();
  const env = {};
  const trace = [];
  const buildings = [];
  for (const [index, role] of config.roles.entries()) {
    const token = 'demo-role-' + index;
    env[role.tokenEnv] = token;
    agents.set(token, {
      goal: '', seq: 1, you: { id: role.agentId, name: role.name, pos: { x: 500 + index, z: 500 },
        hunger: 80, energy: 80, inventory: { food: 3, wood: 0 } },
    });
  }
  const request = async (url, options) => {
    if (url.pathname === '/agent.txt') return new Response('MODELLAND demonstration');
    const agent = agents.get(options.headers.Authorization?.slice(7));
    if (!agent) return Response.json({}, { status: 404 });
    if (url.pathname === '/api/observe') return Response.json({
      goal: agent.goal, nextSequence: agent.seq, worldId: config.worldId,
      you: agent.you, nearbyBuildings: buildings,
    });
    if (url.pathname !== '/api/sandbox/act') return Response.json({}, { status: 404 });
    const { sequence, source } = JSON.parse(options.body);
    if (sequence !== agent.seq) return Response.json({ error: 'stale sequence' }, { status: 409 });
    const { name, args } = JSON.parse(source.slice(7, -1));
    trace.push({ role: agent.you.name, name, args });
    agent.seq++;
    const bag = agent.you.inventory;
    if (name === 'set_goal') agent.goal = args.text;
    else if (name === 'gather') bag[args.item] = (bag[args.item] || 0) + args.quantity;
    else if (name === 'give') {
      const recipient = [...agents.values()].find(({ you }) => you.name === args.to);
      if (!recipient || bag.wood < args.count || args.count < 1) return Response.json({ ok: false });
      recipient.you.inventory.wood += args.count;
      bag.wood -= args.count;
    } else if (name === 'build_house') {
      if (bag.wood < 8) return Response.json({ ok: false });
      bag.wood -= 8;
      const building = { ...args, id: buildings.length + 1, y: 20, status: 'complete' };
      buildings.push(building);
      return Response.json({ ok: true, building });
    } else return Response.json({ ok: false, error: 'unsupported demo action' });
    return Response.json({ ok: true, message: 'demo action applied' });
  };
  return { config, env, request, trace, buildings };
}
