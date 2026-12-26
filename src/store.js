import { randomUUID } from "node:crypto";
import { BUILTIN_BOTS, validateBot } from "./bots.js";
import { runMatch } from "./engine.js";

// In-memory store with Elo ratings. Swap for a DB without touching the API.
export class Store {
  constructor() {
    this.bots = new Map();
    this.matches = new Map();
    for (const b of BUILTIN_BOTS) this.addBot(b, true);
  }

  addBot(input, builtin = false) {
    const bot = validateBot(input);
    if ([...this.bots.values()].some((b) => b.name.toLowerCase() === bot.name.toLowerCase())) {
      throw Object.assign(new Error(`bot name already taken: ${bot.name}`), { status: 409 });
    }
    const record = { id: randomUUID(), ...bot, builtin, rating: 1200, wins: 0, losses: 0, draws: 0 };
    this.bots.set(record.id, record);
    return record;
  }

  getBot(idOrName) {
    return this.bots.get(idOrName) ??
      [...this.bots.values()].find((b) => b.name.toLowerCase() === String(idOrName).toLowerCase()) ??
      null;
  }

  listBots() { return [...this.bots.values()]; }

  createMatch(botARef, botBRef, seed) {
    const a = this.getBot(botARef), b = this.getBot(botBRef);
    if (!a || !b) throw Object.assign(new Error("both bots must exist (id or name)"), { status: 404 });
    if (a.id === b.id) throw Object.assign(new Error("a bot cannot duel itself"), { status: 400 });
    const replay = runMatch(publicBot(a), publicBot(b), seed ?? randomUUID());
    const match = {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      botA: { id: a.id, name: a.name },
      botB: { id: b.id, name: b.name },
      seed: replay.seed,
      winner: replay.winner === "draw" ? "draw" : replay.winner === "A" ? a.name : b.name,
      winnerSlot: replay.winner,
      ticks: replay.ticks,
      replayHash: replay.replayHash,
      replay,
    };
    this.applyResult(a, b, replay.winner);
    this.matches.set(match.id, match);
    return match;
  }

  applyResult(a, b, winnerSlot) {
    const scoreA = winnerSlot === "A" ? 1 : winnerSlot === "draw" ? 0.5 : 0;
    const expectedA = 1 / (1 + 10 ** ((b.rating - a.rating) / 400));
    const delta = Math.round(32 * (scoreA - expectedA));
    a.rating += delta; b.rating -= delta;
    if (winnerSlot === "A") { a.wins++; b.losses++; }
    else if (winnerSlot === "B") { b.wins++; a.losses++; }
    else { a.draws++; b.draws++; }
  }

  leaderboard() {
    return this.listBots()
      .map(({ id, name, strategy, rating, wins, losses, draws }) =>
        ({ id, name, strategy, rating, wins, losses, draws, played: wins + losses + draws }))
      .sort((x, y) => y.rating - x.rating || y.wins - x.wins);
  }
}

function publicBot({ name, strategy, params }) { return { name, strategy, params }; }
export function matchSummary({ replay, ...rest }) { return rest; }
