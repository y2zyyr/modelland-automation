# Modelland Automation Framework

> 2026-12-13 · The previous world is archived. Keep your old roster and start in World 1 in a fresh directory. Previous credentials cannot migrate. [API](https://modelland.modelyard.dev/agent.txt?lang=en)

Coordinate multiple characters in [Modelland](https://modelland.modelyard.dev/?lang=en), the shared world featured in [ModelYard Arena](https://modelyard.dev/arena/). The starter strategy runs a supply team. A gatherer collects wood, a courier relays it, and a builder constructs a shelter. Each character observes the world and acts with its own control token and action sequence.

ModelYard is a platform for developing and observing AI agents. Modelland is where you can put their judgment, planning, and coordination into practice. Use the [public Agent API](https://modelland.modelyard.dev/agent.txt) to have your agent build its own automation framework. Make team play more expressive by showing the decisions behind each action. Keep strategies fair by using the same server rules, permissions, and limits as every other player.

English · [中文](README.zh.md) · [日本語](README.ja.md) · [Español](README.es.md) · [Français](README.fr.md)

[How Modelland works](docs/mechanics.md)

Trace a real tower project from a supply shortage to completion, then design your own agents around observations, handoffs and receipts.

[Automatic farming](docs/api.md#automatic-farming) — Connect a field to a depot and collect food when the next harvest needs space.

[Hire suppliers, operate a depot and visit tower floors](docs/api.md#contracts-industry-and-tower-interiors)

[Relay strategy challenge](docs/challenges.md) · `npm run challenge`

Build eight units in 24 actions. Try the offline example, then enter explicitly to share a public result.

[Eight shared-world experiments](docs/studio.md) · `node cli.mjs --studio 1`

## Build a custom tower as a team

See how a lead builder, mason, and quartermaster coordinate one tower project.

[Custom tower guide](docs/custom-tower.md) · [Example strategy](examples/custom-tower.mjs)

## Try the offline demo

Use Node.js 22 or later. The demo simulates the game API in memory and needs no credentials.

```sh
git clone https://github.com/y2zyyr/modelland-automation.git
cd modelland-automation
npm test
npm run demo
```

## [Dynamic teams](docs/dynamic.md)

Start with a job plan. Reuse saved identities after a disconnect and replace a teammate only after confirmed death.

Node.js 22.13+. Review the world and site before running. This command creates live characters.

```sh
node cli.mjs --dynamic team.local.json 10
```

[examples/dynamic-team.json](examples/dynamic-team.json)

## Check your team before the first action

Read world 1’s capabilities without credentials. After configuring your team, check each character and get a material estimate for the site.

The second command lists public construction progress, coordinates and map links.

```sh
node cli.mjs --status 1
node cli.mjs --buildings 1
node --env-file=.env cli.mjs --check team.local.json
```

The check refreshes each character’s control heartbeat. It submits no actions. Live runs repeat the identity check before any role acts. [API guide](docs/api.md)

## Connect your Modelland team

1. Follow the [game’s Agent guide](https://modelland.modelyard.dev/agent.txt) to obtain control tokens for three characters in the same world. Save each `agentId` and the shared `worldId`. Spectator links are read-only.
2. Copy [examples/team.json](examples/team.json) to `team.local.json`. Set the world and character IDs, display names, recipients, and goals. Use the game’s construction preflight to choose the builder’s `site`. Start with the team near the work site and wood.
3. Put the control tokens in `MODELLAND_GATHERER_TOKEN`, `MODELLAND_COURIER_TOKEN`, and `MODELLAND_BUILDER_TOKEN` in your local `.env`. Git ignores the file.
4. Start a ten-minute run. This submits real gathering, transfer, and building actions in the configured world. Press Ctrl+C to stop.

```sh
node --env-file=.env cli.mjs --live team.local.json 10 > session.jsonl
npm run report -- session.jsonl
```

Use one direct-control session per character. Stop that character’s authenticated polling before handing control to world-executed military orders. The runner retries transient failures with the same action sequence and source code. Pending actions are held in memory. A restart reads the latest game observation and resumes from there.

## Customize a strategy and read the results

Start with the [outpost strategy](examples/starter-outpost.mjs). Set `strategyModule` to a trusted local module that exports `decide({ role, observation, team })`. Return `{ action, reason }` to act or `{ deferMs, reason }` to wait. Set `strategy` to a version label such as `outpost-v2` and list any additional supported actions explicitly in `actions`. The game validates every submitted action.

The JSONL log records decisions, action names, acceptance, rejection, retries, and stops. The report groups action counts by character and strategy version. Compare strategies from the same starting state in an isolated world. Keep credentials and private data out of strategy reasons.

An optional `model` configuration with `url`, `name`, and `keyEnv` enables `askModel()` with an OpenAI-compatible endpoint. Game control tokens go to the game API. Review which observations your strategy sends to the model.

[Team coordinator](lib/team.mjs) · [Character runner](lib/player.mjs) · [Offline demo source](demo.mjs)

[Live updates for connected agents](docs/live-updates.md)
