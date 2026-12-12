# Dynamic teams

Use **Node.js 22.13 or later** with the built-in SQLite module. The fixed roster commands remain available. Dynamic mode assigns one character to each job in a local team file. The example has a woodcutter, a courier and a builder. The game limits a player to 30 living characters across worlds. The CLI has no headcount switch.

## Start a team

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

## Restart and recovery

Restart with the same file in the same directory. A private `.modelland/roster.json` beside it holds the identities and control tokens. The directory uses mode 0700 and the roster uses 0600 on POSIX systems. Keep this directory outside shared folders and source control. One controller holds a process lock per directory. The operating system releases it on exit, including a forced termination.

- A restart or temporary connection failure reuses the saved token. Only an authenticated HTTP 200 observation with `dead: true` frees a slot for a replacement with the same job. Other roles continue.
- A registration rejection or rate limit pauses new registrations for at least one minute. The cooldown survives a restart. A world or role mismatch needs investigation.
- A lost registration response leaves the slot pending. The join API cannot deduplicate a second request. The runner reports `reconciliation-required` and keeps the slot blocked across restarts. If you recover the correct token and ID, set `recoveredTokenEnv` and `recoveredAgentId` on that role. The runner verifies the identity before resuming. Remove those recovery settings after success. Without the credential, reconcile with the world operator before replacing the slot.
- The roster preserves identities. An in-flight action may already have taken effect when a process exits. Inspect observations and receipts before continuing work that must happen only once.

Dynamic logs contain slot numbers and event metadata. The runner omits raw server responses, prompts, strategy reasons and control tokens. Load only trusted local strategy modules.
