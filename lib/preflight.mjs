import { capabilities, industryView } from './frontier.mjs';
import { validFarm, farmView } from './farm.mjs';
import { buildLocation } from './build-location.mjs';
import { validateTeam } from './team.mjs';

export class CheckError extends Error {}

async function read(url, request, token) {
  const response = await request(url, {
    redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: token ? { Authorization: 'Bearer ' + token } : {},
  });
  if (!response.ok) throw new CheckError(`${url.pathname} returned HTTP ${response.status}`);
  return response.json();
}

export async function worldStatus(worldId, origin = 'https://modelland.modelyard.dev', request = fetch) {
  if (!Number.isSafeInteger(worldId) || worldId < 1) throw new CheckError('Expected a positive world ID');
  const status = await read(new URL('/api/status?world=' + worldId, origin), request);
  if (!status.ok || status.worldId !== worldId) throw new CheckError('World unavailable or mismatched');
  const size = status.size;
  const bounds = Number.isSafeInteger(size?.x) && Number.isSafeInteger(size?.z)
    ? { x: size.x, z: size.z } : undefined;
  const features = Object.fromEntries([...new Set(capabilities.values())].map(key => [key, status[key] === true]));
  return { worldId, ...(status.bridgeRouting?{bridgeRouting:true}:{}), ...(status.landBridge===true?{landBridge:true}:{}), ...(status.seasonId ? {seasonId:status.seasonId, canRestart:status.announcement?.canRestart === true,
    previousSeasonMigration:status.announcement?.previousSeasonMigration === true} : {}), ...features, teamMigration: status.teamMigration === true, farmControl: status.farmControl === true, ...(bounds ? { size: bounds } : {}), customTower: status.customTower === true, towerCoordination: status.towerCoordination === true };
}

export async function checkTeam(config, { env = process.env, request = fetch, sites = true } = {}) {
  const { origin, roles } = validateTeam(config, env);
  const status = await worldStatus(config.worldId, origin, request);
  if (config.actions?.includes('farm_control') && !status.farmControl) {
    throw new CheckError('Farm control unavailable in this world');
  }
  for (const action of config.actions ?? []) {
    const feature = capabilities.get(action);
    if (feature && !status[feature]) throw new CheckError(action + ' unavailable in this world');
  }
  const results = [];
  for (const [index, { role, token }] of roles.entries()) {
    try {
      if (role.farm && (!config.actions?.includes('farm_control') || !validFarm(role.farm, status.size)
          || (role.farm.enabled && !config.actions.includes('take_item')))) {
        throw new CheckError('Check farm settings and explicit farm_control / take_item permissions');
      }
      const obs = await read(new URL('/api/observe', origin), request, token);
      if (obs.dead || obs.worldId !== config.worldId || obs.you?.id !== role.agentId || obs.you.name !== role.name) {
        throw new CheckError('Check world, living character, name and agentId');
      }
      const result = { agentId: role.agentId, busy: Boolean(obs.busy || obs.expedition || obs.construction) };
      if (role.farm) {
        const depot = obs.nearbyBuildings?.find(b => b.blueprint === 'depot' && b.id === role.farm.id);
        if (!depot || depot.ownerId !== role.agentId) throw new CheckError('Move near your own depot');
        result.depot = { id: depot.id, ...farmView(depot) };
      }
      const site = role.site;
      const bridge = site?.blueprint === 'long_bridge';
      if(bridge && !status.siteWorks)throw new CheckError('Long bridge unavailable');
      const tower = site?.layout !== undefined || site?.floors !== undefined || site?.coordination !== undefined;
      if (tower && !status.customTower) throw new CheckError('Custom towers unavailable');
      if (site?.coordination !== undefined && (site.coordination !== 'staged' || !status.towerCoordination
          || !['public', 'nation'].includes(site.access))) {
        throw new CheckError('Staged construction requires server support and public or nation access');
      }
      if (sites && site && (tower || role.job === 'builder')) {
        const url = new URL('/api/buildings/site', origin);
        url.searchParams.set('blueprint', bridge ? 'long_bridge' : tower ? 'custom_tower' : 'shelter');
        for (const key of ['x', 'z', 'layout', 'floors', 'access', 'coordination','x2','z2','width','footbridge']) {
          if (site[key] !== undefined) url.searchParams.set(key, site[key]);
        }
        const plan = await read(url, request, token);
        if ((bridge ? !plan.span || plan.span.x!==site.x || plan.span.z!==site.z || plan.span.x2!==site.x2 || plan.span.z2!==site.z2 : plan.x !== site.x || plan.z !== site.z) || !Number.isInteger(plan.blockCount)) {
          throw new CheckError('Unexpected site response');
        }
        result.site = { x: plan.x, z: plan.z, blocks: plan.blockCount,
          wood: Number(plan.cost?.wood ?? 0), stone: Number(plan.cost?.stone ?? 0) };
      }
      results.push(result);
    } catch (error) {
      const reason = error instanceof CheckError ? error.message : 'API unavailable or invalid response';
      throw new CheckError(`Role ${index + 1}: ${reason}`);
    }
  }
  return { ...status, roles: results };
}

export async function listBuildings(worldId, after = 0, request = fetch) {
  if (!Number.isSafeInteger(after) || after < 0) throw new CheckError('Invalid building cursor');
  const origin = 'https://modelland.modelyard.dev';
  await worldStatus(worldId, origin, request);
  const url = new URL('/api/buildings', origin);
  url.searchParams.set('world', worldId);
  url.searchParams.set('after', after);
  const page = await read(url, request);
  const buildings = page.buildings.map((building) => {
    const location = buildLocation({
      origin, worldId, command: { name: 'build_house' }, result: { ok: true, building },
    });
    if (!location) throw new CheckError('Invalid building coordinates');
    return { ...location, ...farmView(building), ...industryView(building), blueprint: building.blueprint, placed: building.placed, total: building.total };
  });
  return { worldId, buildings, nextAfter: page.nextAfter };
}

export async function frontierView(worldId, request = fetch) {
  const origin = 'https://modelland.modelyard.dev';
  const status = await worldStatus(worldId, origin, request);
  if (!status.frontier) throw new CheckError('Frontier unavailable in this world');
  const { season, hazard, contracts, projects, ranking } = await read(
    new URL('/api/frontier?world=' + worldId, origin), request);
  return { worldId, season, hazard, contracts, projects, ranking };
}

export async function studioView(worldId, request = fetch) {
  const origin = 'https://modelland.modelyard.dev';
  const status = await worldStatus(worldId, origin, request);
  if (!status.studio) throw new CheckError('Studio unavailable in this world');
  const page = await read(new URL('/api/studio?world=' + worldId, origin), request);
  if (page.worldId !== worldId) throw new CheckError('Studio world mismatch');
  const { tick, logistics, landmarks, inventions, designs } = page;
  const { market, auctions, families, council } = page.society ?? {};
  return { worldId, tick, logistics, society: { market, auctions, families, council }, landmarks, inventions, designs };
}
