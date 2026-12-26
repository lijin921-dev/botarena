# BotArena

[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/lijin921-dev/botarena/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/lijin921-dev/botarena/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)


A replayable sealed-bid duel arena for autonomous bots. Two bots bid blind on delivery
orders; the same seed always reproduces the exact same duel log, hash included.

## Open it

No build step, no dependencies, no network requests.

```bash
node serve.ts            # serves game/ on http://localhost:8080
```

Then open <http://localhost:8080>. (`game/index.html` also opens directly from disk —
the scripts are classic scripts, not ES modules.) Screenshot scenes:
`?shot=arena|replay|leaderboard|compare&seed=2026`.

To hand the entry in (copies `game/` + `screenshots/` to `/output`, writes `dossier.json`):

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Rules (exactly as implemented)

- A duel is one sequence of **exactly 30 orders**. Each order needs **1–5 capacity
  units** and has a **price ceiling of 8–28 cents**.
- Each bot starts each playing with **24 capacity**. For every order both bots see the
  order size, the ceiling and their own remaining capacity, and submit one hidden
  integer bid (cents) or pass.
- A bid is valid only if it is **above cost (3¢ per capacity unit)**, **at most the
  ceiling**, and the bot has enough capacity. The **lowest valid bid wins**; equal
  bids go to **Seat A** (fixed priority, shown in the UI). The winner spends the
  capacity and earns **bid − cost**. No valid bid → the order goes to nobody.
- The **same order sequence is played twice with seats swapped** (capacity reset to 24
  each playing). Higher combined profit wins; equal totals draw.
- Deterministic: same seed + same bots ⇒ identical log and identical short hash,
  displayed next to the seed on every screen (large on the Replay screen).

## Screens

1. **Arena** — live duel: pick Bot A / Bot B / seed, play / pause / step forward /
   step back, per-order bids, winner, remaining capacity and running score.
2. **Replay** — reopen a finished duel from its seed and step through it; each order
   explains why it was won or lost. Seed and log hash in large type.
3. **Leaderboard** — round-robin over all built-in bots (each duel already plays both
   seats), W/D/L, league points (3 win / 1 draw), average score, head-to-head.
4. **Compare versions** — version X vs version Y against the same three opponents on
   the same seeds: score difference per opponent and the list of orders whose outcome
   changed.
5. **Developer** — the bot interface, complete duel-log JSON export/import (validated,
   hash-checked, re-run from seed), and a try-your-own-bot box.

## Built-in bots

- **Sprint** — low bids, grabs volume: cost + 1¢ on everything it can carry.
- **Marge** — holds out for margin: passes unless the ceiling leaves ≥5¢ profit.
- **Taktik** — adaptive: prices by remaining capacity vs remaining orders.
- **Zufall-fix** — fixed-seed pseudo-random bids (deterministic from the seed).

Each also has a v1/v2 pair for the version-comparison screen.

## Bot interface

A bot is a plain JavaScript function that receives its visible state and returns an
integer bid in cents, or `null` / `"pass"`:

```js
function myBot(state) {
  // state.order             { size: 1..5, ceiling: 8..28 }
  // state.cost              3 * size — a valid bid must exceed this
  // state.capacityRemaining own capacity left (starts at 24)
  // state.ordersRemaining   including the current order (30..1)
  // state.seat              "A" (wins ties) or "B"
  // state.playing           1 or 2 (seats swap in playing 2)
  // state.score             own profit so far in this playing
  // state.random            deterministic [0,1) derived from the seed
  if (state.order.size > state.capacityRemaining) return null;
  const bid = state.cost + 2;
  return bid <= state.order.ceiling ? bid : null;
}
```

The bot never sees the opponent's bid, capacity or score.

### Add your own bot

In `game/src/builtin-bots.js`, write a bid function and register it in `builtinBots()`
(and optionally a version pair in `builtinBotVersions()`):

```js
define('my-bot', 'MyBot', 'What it does', myBot)
```

`define` is `botInterfaceDefineBot(id, name, tagline, bidFunction)` from
`game/src/bot-interface.js`. Or prototype instantly in the Developer screen's
"Try your bot" box — no file edits needed.

## Layout

```
game/index.html                  the app shell (open this / serve game/)
game/src/bot-interface.js        bot contract: visible state, bid validation
game/src/builtin-bots.js         Sprint, Marge, Taktik, Zufall-fix (+ v1/v2 pairs)
game/src/duel-engine.js          seeded orders, sealed-bid resolution, duel log + hash
game/src/log-export-import.js    duel-log JSON export / import / verify-by-rerun
game/src/leaderboard.js          round-robin league + version comparison
game/src/main.js                 the five screens
game/src/styles.css              dark arena theme
main.ts                          hands the entry in (dossier.json via vendor/)
vendor/makefun-game.ts           vendored make.fun library (unchanged)
serve.ts                         tiny static server for game/
shots.json                       screenshot scenes (arena cover, replay, …)
screenshots/                     PNG/JPEG captures, first by name is the cover
LICENSE                          MIT
```

The older Node prototype (`src/`, `public/`, `docs/`, `test/`, `scripts/`) is kept for
reference; the submitted app is `game/` above.

## Tests

```bash
node --test test/botarena-engine.test.js   # rules, determinism, round-robin, log round-trip
```

MIT licensed — see `LICENSE`. No external libraries, fonts or network requests.
