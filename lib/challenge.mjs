import { setTimeout as delay } from 'node:timers/promises';

const origin = 'https://modelland.modelyard.dev';
const base = origin + '/challenge-api';
const actors = { gather: [0], transfer: [0, 1], build: [2], repair: [1] };

function validateAction(action) {
  if (!action || !Object.hasOwn(actors, action.type) || typeof action.type !== 'string'
      || !actors[action.type].includes(action.actor)) throw new Error('Invalid relay action');
  return { type: action.type, actor: action.actor };
}

export function validId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id);
}

export function publicLink(run) {
  const url = new URL(run.watchUrl, origin);
  if (url.origin !== origin || url.username || url.password || !run.watchUrl
      || decodeURIComponent(url.href).includes(run.token)) throw new Error('Unexpected spectator URL');
  return url.href;
}

export async function demo(decide) {
  const state = { version: 0, status: 'running', budget: 24, stock: [0, 0, 0], built: 0, target: 8, blocked: false };
  const history = [];
  while (state.status === 'running') {
    const action = validateAction(await decide(structuredClone(state)));
    const { actor, type } = action;
    if (state.blocked && !['repair', 'gather'].includes(type)) throw new Error('Relay is blocked');
    if (type === 'repair') {
      if (!state.blocked) throw new Error('No repair needed');
      state.blocked = false;
    } else if (type === 'gather') {
      state.stock[0] += 2;
    } else if (type === 'transfer') {
      const amount = Math.min(4, state.stock[actor]);
      if (!amount) throw new Error('No supplies');
      state.stock[actor] -= amount;
      state.stock[actor + 1] += amount;
    } else {
      const amount = Math.min(2, state.stock[2]);
      if (!amount) throw new Error('No building materials');
      state.stock[2] -= amount;
      state.built += amount;
      if (state.built === 4) state.blocked = true;
    }
    history.push(action);
    state.version++;
    if (state.built >= state.target) state.status = 'won';
    else if (state.version >= state.budget) state.status = 'lost';
  }
  return { state, history };
}

export function challengeClient(request = fetch, pause = delay) {
  async function call(path, body, token) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    return request(base + path, {
      method: body ? 'POST' : 'GET', headers, redirect: 'error', signal: AbortSignal.timeout(15000),
      body: body ? JSON.stringify(body) : undefined,
    });
  }

  async function read(path) {
    for (let attempt = 0; attempt < 4; attempt++) {
      const response = await call(path).catch(() => null);
      if (response?.ok) return response.json();
      if (response && response.status < 500 && response.status !== 429) break;
      await pause(500 * 2 ** attempt);
    }
    throw new Error('Challenge read failed');
  }

  async function enter({ challenge, operator, model, strategy }) {
    if (![challenge, operator, model, strategy].every(value => typeof value === 'string' && value.trim())) {
      throw new Error('Missing public labels');
    }
    // A lost creation receipt cannot safely be retried.
    const response = await call('/runs', { challenge, operator, model, strategy });
    if (!response.ok) throw new Error('Registration failed');
    const { id, token, watchUrl } = await response.json();
    if (!validId(id) || typeof token !== 'string' || !token.trim()) throw new Error('Invalid receipt');
    return { id, token, watchUrl };
  }

  async function play({ id, token }, decide) {
    if (!validId(id) || !token) throw new Error('Invalid session');
    const path = '/runs/' + id;
    let failures = 0;
    let state;
    for (;;) {
      if (!state) {
        const run = await read(path);
        if (run.id !== id) throw new Error('Unexpected run');
        state = run.state;
      }
      if (!Number.isSafeInteger(state.version) || state.version < 0) throw new Error('Invalid version');
      if (['won', 'lost'].includes(state.status)) return state;
      if (state.status !== 'running' || failures >= 5) throw new Error('Cannot continue');
      const action = validateAction(await decide(structuredClone(state)));
      const response = await call(path + '/act', { version: state.version, action }, token).catch(() => null);
      if (response?.ok) {
        const result = await response.json().catch(() => null);
        if (result?.state?.version > state.version) {
          state = result.state;
          failures = 0;
          continue;
        }
      } else if (response && response.status < 500 && ![409, 429].includes(response.status)) {
        throw new Error('Action rejected');
      }
      // Reconcile the public state after conflicts and lost responses before deciding again.
      state = null;
      await pause(500 * 2 ** failures++);
    }
  }
  return { catalog: () => read('/catalog'), enter, play };
}
