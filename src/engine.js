import { createHash } from "node:crypto";
import { createRng, rngInt } from "./rng.js";
import { decide } from "./bots.js";

export const ARENA = { width: 12, height: 12 };
export const MAX_TICKS = 200;
const ATTACK_RANGE = 3, ATTACK_COST = 25, SHIELD_COST = 20;

// Run one duel. Deterministic: identical (botA, botB, seed) => identical
// frames, events and replayHash on any machine.
export function runMatch(botA, botB, seed = "default") {
  const rng = createRng(seed);
  const fighters = [
    { slot: "A", name: botA.name, x: 2, y: 6, hp: 100, energy: 50, shield: false },
    { slot: "B", name: botB.name, x: 9, y: 6, hp: 100, energy: 50, shield: false },
  ];
  const bots = [botA, botB];
  const frames = [snapshot(0, fighters, [])];
  let winner = null, tick = 0;

  while (tick < MAX_TICKS && !winner) {
    tick++;
    const events = [];
    // Both bots decide from the same pre-tick state (simultaneous ticks).
    const actions = fighters.map((f, i) => decide(bots[i], f, fighters[1 - i], rng, ARENA));
    fighters.forEach((f) => { f.shield = false; });

    // Shields first, then movement, then attacks: fixed resolution order.
    actions.forEach((a, i) => {
      const f = fighters[i];
      if (a.type === "shield" && f.energy >= SHIELD_COST) {
        f.energy -= SHIELD_COST; f.shield = true;
        events.push({ tick, slot: f.slot, type: "shield" });
      }
    });
    actions.forEach((a, i) => {
      const f = fighters[i];
      if (a.type === "move") {
        const nx = Math.min(ARENA.width - 1, Math.max(0, f.x + a.dx));
        const ny = Math.min(ARENA.height - 1, Math.max(0, f.y + a.dy));
        const foe = fighters[1 - i];
        if (nx === foe.x && ny === foe.y) {
          events.push({ tick, slot: f.slot, type: "blocked", x: f.x, y: f.y });
        } else {
          f.x = nx; f.y = ny;
          events.push({ tick, slot: f.slot, type: "move", x: nx, y: ny });
        }
      } else if (a.type === "charge") {
        f.energy = Math.min(100, f.energy + 30);
        events.push({ tick, slot: f.slot, type: "charge", energy: f.energy });
      }
    });
    actions.forEach((a, i) => {
      const f = fighters[i], foe = fighters[1 - i];
      if (a.type !== "attack") return;
      if (f.energy < ATTACK_COST) { events.push({ tick, slot: f.slot, type: "fizzle" }); return; }
      f.energy -= ATTACK_COST;
      const dist = Math.abs(f.x - foe.x) + Math.abs(f.y - foe.y);
      if (dist > ATTACK_RANGE) { events.push({ tick, slot: f.slot, type: "miss", dist }); return; }
      let dmg = rngInt(rng, 8, 16) - (dist - 1) * 2;
      if (foe.shield) dmg = Math.max(1, Math.floor(dmg / 3));
      foe.hp = Math.max(0, foe.hp - dmg);
      events.push({ tick, slot: f.slot, type: "hit", damage: dmg, targetHp: foe.hp, shielded: foe.shield });
    });

    fighters.forEach((f) => { f.energy = Math.min(100, f.energy + 6); });
    frames.push(snapshot(tick, fighters, events));

    const [a, b] = fighters;
    if (a.hp <= 0 && b.hp <= 0) winner = "draw";
    else if (b.hp <= 0) winner = "A";
    else if (a.hp <= 0) winner = "B";
  }
  if (!winner) {
    const [a, b] = fighters;
    winner = a.hp === b.hp ? "draw" : a.hp > b.hp ? "A" : "B";
  }

  const replay = { version: 1, seed: String(seed), arena: ARENA, bots: [botA, botB], frames, winner, ticks: tick };
  replay.replayHash = hashReplay(replay);
  return replay;
}

function snapshot(tick, fighters, events) {
  return {
    tick,
    fighters: fighters.map(({ slot, name, x, y, hp, energy, shield }) =>
      ({ slot, name, x, y, hp, energy, shield })),
    events,
  };
}

export function hashReplay(replay) {
  const { replayHash, ...rest } = replay;
  return createHash("sha256").update(JSON.stringify(rest)).digest("hex");
}

// Re-run a stored replay's inputs and confirm it reproduces bit-for-bit.
export function verifyReplay(replay) {
  const rerun = runMatch(replay.bots[0], replay.bots[1], replay.seed);
  return { ok: rerun.replayHash === replay.replayHash, expected: replay.replayHash, actual: rerun.replayHash };
}
