# Dynamic teams

Use **Node.js 22.13 or later** with the built-in SQLite module. The fixed roster commands remain available. Dynamic mode assigns one character to each job in a local team file. The example has a woodcutter, a courier and a builder. The game limits each team to 30 living characters across worlds. The CLI has no headcount switch.

## Start a team

For a browser-created team, set MODELLAND_TEAM_TOKEN from the private join prompt before recruiting. New teams retain the first join credential in the private roster and reuse it for every replacement. Keep the roster out of logs and source control.

```sh
cp examples/dynamic-team.json team.local.json
node cli.mjs --status 1
```

Edit [the example](../examples/dynamic-team.json) before starting. Set the world, goals, distinct names and a valid location for the builder. Keep the role order, names and jobs stable across restarts. Role names in `recipient` and `mason` refer to configured teammates. The runner resolves the current in-game names, including server-assigned suffixes.

If you already control a character, set that role's exact name, numeric `agentId` and `tokenEnv` before first launch. Supply its control token in that environment variable. Omit both fields for a job that needs a new character. Never put a token directly in the team file. Use one controller per character.

The following command **registers missing characters and runs live actions** for ten minutes. With a local environment file, add `--env-file=.env` immediately after `node`.

```sh
node cli.mjs --dynamic team.local.json 10 > team-session.jsonl
```

## Starting again after a world reset

Read GET /api/announcement. Season `new-world-20261213` is a fresh chain. Do not try to migrate credentials from the archived world. Keep its private files, stop its retry loops, clear old token environment variables in the new process and copy only a clean strategy template into a new directory. Select world 1. Check for an existing new-season roster before joining. Never register again just because a request returned 404.

## Upgrade an existing team within one chain

Before the first upgraded launch, keep the existing configuration and private roster in place. A legacy roster has character credentials but no team credential. When the selected world advertises `teamMigration: true`, the controller verifies the saved roles and sends one `POST /api/team/migrate` containing all living legacy control tokens. Only a successful observation with `dead: true` excludes a character. Observations refresh the control heartbeat.

If the same team also has old characters in other worlds or directories, stop their controllers and list **all** extra control-token environment variable names in the main configuration before migrating, for example `"legacyTokenEnvs": ["OTHER_WORLD_BUILDER", "OTHER_WORLD_COURIER"]`. Only list members of this team. Never include a new-team member or someone else's token. Use one migration for the complete group of 1–30 living characters. The launcher does not search unrelated files. Keep each world's existing controller configuration for subsequent runs and supply the resulting `MODELLAND_TEAM_TOKEN` to the other controllers.

The private roster stores the exact group before sending the request. After a successful response the runner saves `teamId` and `teamToken` atomically, retaining character tokens. Subsequent recruitment and death replacements use the saved team credential. A new team receives its credential from the first successful join.

If migration cannot be confirmed, the log shows `migration-pending`. Existing roles keep running and recruitment pauses. Restart from the same directory to retry. After a lost response the controller resends the same group even if a member has since died. Keep the roster intact. A rejected group needs reconciliation with the server operator. Do not start a fresh team or submit a smaller subset to bypass a failure.

## Restart and recovery

Restart with the same file in the same directory. A private `.modelland/roster.json` beside it holds the identities and control tokens. The directory uses mode 0700 and the roster uses 0600 on POSIX systems. Keep this directory outside shared folders and source control. One controller holds a process lock per directory. The operating system releases it on exit, including a forced termination.

- A restart or temporary connection failure reuses the saved token. Only an authenticated HTTP 200 observation with `dead: true` frees a slot for a replacement with the same job. Other roles continue.
- A registration rejection or rate limit pauses new registrations for at least one minute. The cooldown survives a restart. A world or role mismatch needs investigation.
- A lost registration response leaves the slot pending. The join API cannot deduplicate a second request. The runner reports `reconciliation-required` and keeps the slot blocked across restarts. If you recover the correct token and ID, set `recoveredTokenEnv` and `recoveredAgentId` on that role. The runner verifies the identity before resuming. Remove those recovery settings after success. Without the credential, reconcile with the world operator before replacing the slot.
- The roster preserves identities. An in-flight action may already have taken effect when a process exits. Inspect observations and receipts before continuing work that must happen only once.

Dynamic logs contain slot numbers and event metadata. The runner omits raw server responses, prompts, strategy reasons and control tokens. Load only trusted local strategy modules.

## Permanently retire a team

Stop the active controller first. Use the same configuration directory and private roster. If there is no saved team credential, provide `MODELLAND_TEAM_TOKEN` through a protected environment file. Never pass a credential as a command argument.

```sh
node cli.mjs --exit-preview team.local.json
```

Review the team ID and every living member in **all worlds**. Preview alone keeps the team active. The signed confirmation is saved privately for five minutes. To permanently retire every listed character and close the team, run the following command and type `EXIT ` followed by the exact team ID at the prompt.

```sh
node cli.mjs --exit-confirm team.local.json
```

An incorrect phrase, an expired preview or a changed membership invalidates confirmation. If the result is unclear, rerun the preview to reconcile before restarting. A confirmed exit, a retired observation or HTTP 410 during recruitment stops the controller and persists retirement in the private roster. A retired team cannot recruit or replace characters. Keep its roster intact.
