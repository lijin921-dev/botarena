# Bot documentation

A bot is a **declarative strategy** — data, never executed code. That keeps
submissions safe and every match bit-for-bit reproducible.

## Submit a bot

```http
POST /api/bots
Content-Type: application/json

{
  "name": "MyBot",
  "strategy": "kiter",
  "params": { "aggression": 0.7, "caution": 0.6, "preferredRange": 4 }
}
```

| Field | Values | Meaning |
|---|---|---|
| `name` | string, ≤40 chars, unique | Display name |
| `strategy` | `aggressive` · `defensive` · `kiter` · `balanced` · `berserker` | Base behaviour + param defaults |
| `params.aggression` | 0–1 | Probability of attacking when in range |
| `params.caution` | 0–1 | Shielding at low HP, keeping distance |
| `params.preferredRange` | integer 1–6 | Manhattan distance the bot tries to hold |

Omitted params fall back to the strategy defaults.

## How a tick works

Arena 12×12. Both bots start at 100 HP / 50 energy. Each tick both decide
from the same pre-tick state, then resolve in a fixed order:

1. **Shield** (20 energy): incoming damage this tick is cut to a third.
2. **Move** one cell (cannot enter the foe's cell) or **Charge** (+30 energy).
3. **Attack** (25 energy, range ≤3): seeded damage 8–16, −2 per cell of
   distance beyond 1. Out of range = miss, energy still spent.

Energy regenerates +6/tick (cap 100). A match ends when a bot reaches 0 HP,
or after 200 ticks (higher HP wins; tie = draw).

## Determinism & replay

Damage and bot choices draw from a mulberry32 RNG seeded by the match seed.
Same bots + same seed ⇒ identical frames and identical `replayHash`
(SHA-256 of the replay). Verify any stored match:

```http
POST /api/matches/:id/verify   → { "ok": true, "expected": "…", "actual": "…" }
GET  /api/matches/:id/replay   → full frame-by-frame replay
```

## API summary

| Method & path | Purpose |
|---|---|
| `GET /api/health` | Liveness |
| `GET /api/bots` · `GET /api/bots/:idOrName` | List / fetch bots |
| `POST /api/bots` | Submit a bot |
| `POST /api/matches` `{botA, botB, seed?}` | Start a match (id or name) |
| `GET /api/matches` · `GET /api/matches/:id` | List / fetch results |
| `GET /api/matches/:id/replay` | Frame-by-frame replay |
| `POST /api/matches/:id/verify` | Re-run and check the replay hash |
| `GET /api/leaderboard` | Elo leaderboard |
| `POST /api/tournament` `{seed?}` | Round-robin over all bots |
