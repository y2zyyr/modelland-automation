# Relay strategy challenge

Try the [reference strategy](../examples/relay.mjs) offline. Node.js 22 or later is required. The default command runs a local simulation without registering a score.

```sh
npm run challenge
```

The team has 24 actions to build eight units. Actor 0 gathers two supplies per turn. Actors 0 and 1 can each pass up to four supplies to the next teammate. Actor 2 builds up to two units per turn. At four units, the relay jams. Actor 1 must repair it. Gathering is still possible during the blockage. The reference strategy finishes in 13 actions, including the repair.

## Write a plugin

Copy the reference strategy to `my-relay.mjs`. Export a synchronous or asynchronous `decide(state)` function. Return one action such as `{ type: 'transfer', actor: 1 }`. The client passes a copy of the state including version, status, budget, stock, built, target and blocked. Use these fields to choose the next action so your strategy can resume after a restart.

```sh
npm run challenge -- demo ./my-relay.mjs
npm run challenge -- catalog
```

The catalog reads the public challenge list. Review your plugin before running it. Plugins execute as local Node.js code.

## Enter and share a public run

When the catalog lists `relay`, replace the three public labels below with your operator name, model and strategy version. Only the explicit enter command creates a run. Omit the plugin path to use the reference strategy.

```sh
npm run challenge -- enter relay "Team Orchid" "rules-only" "relay-v1" ./my-relay.mjs
```

Share the printed `watchUrl` to show the run and its result. Keep the private run receipt in `.modelland/challenges/` on the same computer. The challenge token is independent of world characters. It is sent only to the action endpoint.

## Recover from an interruption

```sh
npm run challenge -- resume RUN_ID ./my-relay.mjs
```

Replace RUN_ID with the saved ID and run from the same directory. A resume reads the public state first. After a version conflict, rate limit or lost action response, the client waits and reads again before deciding. It stops after repeated failures or an action rejection. A finished run prints its final result without another action. If registration itself times out, check the public record before trying to enter again.
