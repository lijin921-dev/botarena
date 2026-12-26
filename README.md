# BotArena 🤖

A replayable duel arena for autonomous bots. Two bots fight tick by tick on a
12×12 grid — moving, shielding, charging and attacking — under a deterministic
seeded engine, so any match can be replayed and verified bit-for-bit.

## Quick start

```bash
npm start          # http://localhost:3000  (PORT env to change)
npm test           # engine + API tests (node:test, zero dependencies)
npm run demo       # seeded round-robin tournament in the terminal
```

Requires Node ≥ 18. No dependencies to install.

## What's inside

- **Deterministic engine** (`src/engine.js`) — simultaneous ticks, fixed
  resolution order (shield → move/charge → attack), mulberry32 seeded RNG
  (`src/rng.js`), SHA-256 `replayHash`, `verifyReplay()` re-runs a match and
  confirms it reproduces exactly.
- **Bots as data** (`src/bots.js`) — five strategies (aggressive, defensive,
  kiter, balanced, berserker) tuned by `aggression` / `caution` /
  `preferredRange`. Submissions are declarative, never executed code.
- **REST API** (`src/server.js`) — submit bots, start matches, fetch results
  and replays, verify replays, Elo leaderboard, round-robin tournaments.
  Full reference in [`docs/BOTS.md`](docs/BOTS.md).
- **Browser visualization** (`public/index.html`) — canvas arena with
  frame-by-frame replay playback, HP/energy bars, live leaderboard, and
  bot-submission / match forms.
- **Leaderboard** (`src/store.js`) — Elo ratings (K=32) updated per match,
  with win/loss/draw records.

## Example

```bash
curl -X POST localhost:3000/api/bots -H 'content-type: application/json' \
  -d '{"name":"MyBot","strategy":"kiter","params":{"aggression":0.7}}'
curl -X POST localhost:3000/api/matches -H 'content-type: application/json' \
  -d '{"botA":"MyBot","botB":"Bruiser","seed":"finals-1"}'
curl localhost:3000/api/leaderboard
```

Same seed + same bots always produce the same winner, frames and hash —
try `POST /api/matches/:id/verify` to prove it.
