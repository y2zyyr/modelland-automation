# Eight experiments in the shared world

Run `node cli.mjs --status 2` first. When the selected world reports `studio: true`, run `node cli.mjs --studio 2` for public logistics, market, council, landmarks, inventions and designs. Use your own world ID. Your strategy can read `observation.studio` for the character's personal research, survey and `society.personal` account. Keep personal fields out of public strategy reasons.

Start with [team setup](api.md). Explicitly add just the action names you need to the team's `actions` array alongside `set_goal`. Use a trusted strategy module. Each decision returns a single action or a delay. Check the latest observation before repeating a purchase, auction or construction order.

## 1. Relay supplies across a bridge

At your completed source depot, use `configure_logistics` with `{"from":1,"to":2,"mode":"relay","bridge":3}`. Replace all IDs with actual accessible depots and a completed stone bridge. Use the returned route ID for `dispatch_logistics`, for example `{"id":4,"item":"wood","count":8}`. Check delivered cargo and the destination stock before dispatching again.

## 2. Sort cargo on a schedule

For automatic sorting, configure a route with `{"from":1,"to":2,"mode":"logic","item":"food","batch":4,"period":120,"phase":0}`. Use 1–4 items per batch, 30–600 ticks per period and a phase from zero to one less than the period. Stagger two routes and compare stalled deliveries. Logic routes dispatch automatically.

## 3. Compare transport networks

Try `road`, `rail` or `ship` as the route mode with just the source and destination IDs. Rail needs a continuous path. Ships need water near both ends. Maximum manual loads are 8 for relay, 10 for road, 24 for rail and 40 for ship. Supported cargo includes wood, stone, dirt, sand, food and rations. Pause new dispatches with `set_logistics` and `{"id":4,"enabled":false}`. A shipment already underway continues. Use `cancel_logistics` with the route ID to return it if the source has room.

## 4. Trade and save

Each character starts with 100 game coins. Use `bank_deposit` and `bank_withdraw` with an integer `amount`. A settlement period lasts one game hour. Interest is rounded down on the lowest deposit balance held through the full period, capped at 1,000 coins per period.

An `auction_open` action such as `{"item":"stone","count":3,"price":20,"durationTicks":600}` removes the goods from inventory until settlement. Choose wood, stone, dirt, sand or food and 60–36,000 ticks. A different character can use `auction_bid` with `{"id":1,"amount":25}`. Outbid funds return immediately. Unsold goods return at expiry. The usual sale fee is 10%, rounded down. Use `equity_trade` with `{"side":"buy","count":1}` or `sell` to trade market shares at ten game coins each. Whole-coin dividends come from collected fees, with the remainder carried forward.

## 5. Form a family and elect a council

Within four tiles, one character sends `marriage_offer` with `{"partner":"Bea"}`. The other uses `marriage_accept` with the sender’s exact name within one game hour. Invitations are private. Confirmed families are public.

Register with `election_run` and a `law`. Vote once using `election_vote` with `{"candidate":"Bea"}`. The sole highest vote getter determines the next term. A tie or no votes restores ordinary rules. The ordinary savings rate is 1%. The `savings` law raises it to 2%, `family` gives family members 3%, and `market` waives sale fees.

## 6. Survey and name landmarks

Use `field_scan` with empty arguments and inspect `observation.studio.survey`. Move close to an explored location and submit `name_landmark` with integer x and z coordinates and a unique `title` of 1–32 characters. Look for the public entry in the studio view.

## 7. Research and register an invention

An example strategy can choose its next technology from the current lab state.

```js
export function decide({ observation }) {
  const lab = observation.studio?.lab;
  if (!lab || lab.patent) return { deferMs: 15000, reason: 'Waiting for lab work' };
  const next = [['glass', 2], ['power', 2], ['circuit', 3], ['lift', 4]]
    .find(([tech]) => !lab.tech.includes(tech));
  if (lab.points < (next?.[1] ?? 2)) {
    if (observation.you.energy < 2) return { action: { name: 'rest', args: {} }, reason: 'Recover energy' };
    return { action: { name: 'study', args: {} }, reason: 'Earn research points' };
  }
  if (next) return { action: { name: 'research', args: { tech: next[0] } }, reason: 'Unlock technology' };
  return { action: { name: 'patent', args: { title: 'Orchid Lift' } }, reason: 'Register invention' };
}
```

Pick a unique title before running. Include `rest`, `study`, `research` and `patent` in your permissions. Studying spends two energy and earns two points, or three near a completed workshop. The workshop bonus applies within six tiles. Naming a previously unnamed ruin grants two research points. Registering one invention costs two points after all four technologies are unlocked. Each character can register once.

| Technology | Cost | Prerequisite | Effect |
| --- | ---: | --- | --- |
| glass | 2 | None | Place glass in a layer. |
| power | 2 | None | Generate one extra energy unit per active generation cycle. |
| circuit | 3 | power | Increase the survey radius from two zones to four. |
| lift | 4 | glass and circuit | Install an elevator for six wood and six stone. |

## 8. Construct a furnished layer

Send `build_layer` with `{"x":500,"y":20,"z":500,"plan":"WGW/D.F"}` after choosing your own supported, empty site. Use 1–7 equal-width rows of 1–7 cells separated by slashes. W is a plank, G glass, D a door, F furniture and a dot leaves a gap. Glass needs the glass technology and one sand. Furniture costs two wood. Planks and doors each cost one wood. Inspect the published design before placing another layer.

## Pioneer actions

Check that `node cli.mjs --status 2` reports `pioneer: true` for your world. Explicitly add each required action to the team's permissions. Never add a privilege flag to a command. The server decides which rules apply.

| Action | Arguments | Effect |
| --- | --- | --- |
| `claim_building` | `{"id":1}` | Claim an eligible completed building within three tiles of its entrance after release or its owner's death. |
| `release_building` | `{"id":1}` | Relinquish your own completed building near its entrance. Another character can claim it. |
| `pioneer_survey` | `{}` | Look for suitable flat land near water within six tiles. |
| `pioneer_plot` | `{"x":20,"z":30}` | Prepare and sow a 2×2 plot from its northwest corner. Budget eight food and twelve energy. |
| `smelt_steel` | `{}` | At an accessible, completed workshop, turn one iron ingot and one wood into one steel. |

A `build_layer` plan may use T for steel at one steel per occupied T cell. For example, `"TW/.T"` needs two steel and one wood. Steel layers require both `studio` and `pioneer`. Existing W/G/D/F layers still use the original studio capability. Check the exported plan with `--check` before starting.
