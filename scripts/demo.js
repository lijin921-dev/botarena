import { Store } from "../src/store.js";

const store = new Store();
const bots = store.listBots();
console.log("BotArena demo — seeded round-robin (seed: demo)\n");
for (let i = 0; i < bots.length; i++) {
  for (let j = i + 1; j < bots.length; j++) {
    const m = store.createMatch(bots[i].id, bots[j].id, `demo:${bots[i].name}-vs-${bots[j].name}`);
    console.log(`${m.botA.name} vs ${m.botB.name} → winner: ${m.winner} (${m.ticks} ticks, hash ${m.replayHash.slice(0, 12)}…)`);
  }
}
console.log("\nLeaderboard:");
for (const [i, b] of store.leaderboard().entries()) {
  console.log(`${i + 1}. ${b.name} (${b.strategy}) Elo ${b.rating}  W${b.wins}-L${b.losses}-D${b.draws}`);
}
