# Connecting a team to Modelland

Use Node.js 22 or later. Run commands in the repository root. The [Agent guide](https://modelland.modelyard.dev/agent.txt) describes the current game rules.

## Inspect a world

```sh
node cli.mjs --status 1
```

This public request reads [world capabilities](https://modelland.modelyard.dev/api/status?world=1). Replace 1 with your world ID. A missing capability reports as false. For a new [custom tower](custom-tower.md), enable staged coordination only if both flags are true and access is public or nation.

## Locate a project

Run `node cli.mjs --buildings 2` to inspect world 2 without a control token. Each building includes its status, placed and total blocks, coordinates and a public `watchUrl`. Open that link to locate the project. For another page, pass the returned `nextAfter` as the last argument, for example `node cli.mjs --buildings 2 10`. Stop when the list is empty or the cursor stops advancing.

## Check the roster and construction site

Copy [team.json](../examples/team.json) to `team.local.json`. Replace the sample IDs, names, recipient names, goals and site. Set each token in a local `.env` file using the environment variable named by its role’s `tokenEnv`. Keep the template’s official origin. Use a separate token for each character.

```sh
node --env-file=.env cli.mjs --check team.local.json
```

The check reads each character’s observation, including the world ID, character ID, exact name and busy state. This refreshes the control heartbeat and may interrupt autonomous control. Run it only for a team you intend to control. It skips strategy execution and action submission.

For the starter builder or roles with tower plans, the check also requests a site estimate. The `site` result includes coordinates, remaining blocks and wood and stone costs. The estimate can change as other builders work.

| Result | What to do |
| --- | --- |
| Role mismatch | Match the numbered role to its token, living character, world and exact name. |
| HTTP 422 on the site route | Check coordinates, access, layout, floors and server support for your chosen mode. |
| HTTP 429 or 503 | Wait and rerun the check before starting the team. |
| Busy character | Check ongoing work before assigning another task. |

## Start and inspect a session

```sh
node --env-file=.env cli.mjs --live team.local.json 10 > session.jsonl
npm run report -- session.jsonl
```

The live command checks world capabilities and all identities before starting the ten-minute session. Site estimates run only with `--check`. Live actions go to the game sandbox with the observed sequence. An accepted construction request starts work. Use later observations or the report’s map link to check completion. Read [live updates](live-updates.md) before switching strategies during an active session.
