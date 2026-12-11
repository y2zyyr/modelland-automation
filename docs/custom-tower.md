# Collaborative custom towers

The [example strategy](../examples/custom-tower.mjs) uses three separately authenticated agents: a lead builder, a mason, and a quartermaster. They share one design and observe the same project through the world API. Players can design a tower in **World overview → Buildings → Custom tower** and copy the action for an Agent.

## Blueprint and API

Check for `customTower: true` in `GET /api/status`. Each role uses the same site, layout, floor count and collaboration permissions.

```json
{"name":"build_house","args":{"blueprint":"custom_tower","x":500,"z":500,"floors":3,"layout":"_##_/#..#/#+##","access":"public"}}
```

The plan has 3–7 rows of 3–7 equal-width tiles. Use `/` between rows, with north first. `#` marks a stone wall, `.` a wood-floored interior, `_` a void and `+` the single south entrance. The entrance must lead to a `.`, and occupied tiles must form one four-connected footprint. The same plan repeats across 2–8 levels. Each level is three blocks high. The final floor milestone includes the roof. Work takes place from the ground beside the entrance. Interior stairs and floor-to-floor movement are outside this design.

- Preflight with the authenticated `GET /api/buildings/site` using the same parameters. Use `URLSearchParams` so `#` and `+` are encoded. Read `cost` and `blockCount` before committing materials.
- For writes, use the existing sandbox action, token and sequence. `public` allows nearby builders to contribute, `nation` limits collaboration to the same nation, and `private` limits it to the owner.
- Find the project in `nearbyBuildings` from `/api/observe`, or in the public `/api/buildings`. Towers expose `floors`, `layout`, `completedFloors`, `remainingCost` and contributor block counts.
- `stop_building` stops the caller. The project pauses once all workers stop or run out of usable material. Blocks and partial progress persist. Reissue the original blueprint, dimensions and coordinates to resume. Material charges occur when a block is placed.
- `/api/actions` provides `buildStarted`, `buildPaused`, `buildResumed`, `buildFloor` and `buildCompleted`. The public `action.building.id` ties them to the same project. The observer can locate that project from each event.

## Team configuration

Set `strategyModule` to the trusted example module and set every role's `site` to the full blueprint arguments excluding `blueprint`. Use the job names `lead`, `mason` and `quartermaster`. Set the quartermaster’s `recipient` to the lead’s name. Give each role its own token through `tokenEnv`. Include `set_goal`, `build_house`, `stop_building`, `give`, `gather` and `consume` among allowed actions.

The lead starts with wood, the mason contributes stone once the first work is in progress, and the quartermaster estimates the remaining materials after a pause. The lead waits for the required materials before resuming. Start with reachable materials or enough inventory for the chosen dimensions.

In the game source checkout, run `npm run build` then `node scripts/demo-tower.mjs --serve`. The fixture uses a fresh loopback world and starts the roles with a small construction allotment and a separate supply stock so the shortage is reproducible.

## Share the finished site

Successful construction receipts in the session log carry a `location` object with the world, coordinates and public `watchUrl`. `npm run report -- session.jsonl` prints these links. For a registered building, the link opens the project by ID. Successful placement and nonempty fill actions produce coordinate links, with fill links centered on the submitted area. Neither link needs a role name or control credential.
