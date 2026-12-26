// Declarative bot strategies. Bots are data, never executed code, so the
// public API can accept submissions safely while staying fully deterministic.

export const STRATEGIES = ["aggressive", "defensive", "kiter", "balanced", "berserker"];

export function validateBot(input) {
  if (!input || typeof input !== "object") throw new Error("bot must be an object");
  const name = String(input.name ?? "").trim();
  if (!name || name.length > 40) throw new Error("name is required (max 40 chars)");
  const strategy = input.strategy ?? "balanced";
  if (!STRATEGIES.includes(strategy)) {
    throw new Error(`strategy must be one of: ${STRATEGIES.join(", ")}`);
  }
  const clamp = (v, d) => {
    const n = Number(v ?? d);
    if (!Number.isFinite(n)) throw new Error("params must be numbers");
    return Math.min(1, Math.max(0, n));
  };
  const preferredRange = Math.round(Number(input.params?.preferredRange ?? defaultRange(strategy)));
  if (!Number.isInteger(preferredRange) || preferredRange < 1 || preferredRange > 6) {
    throw new Error("params.preferredRange must be an integer 1..6");
  }
  return {
    name,
    strategy,
    params: {
      aggression: clamp(input.params?.aggression, defaultAggro(strategy)),
      caution: clamp(input.params?.caution, defaultCaution(strategy)),
      preferredRange,
    },
  };
}

function defaultRange(s) { return { aggressive: 1, berserker: 1, defensive: 3, kiter: 4, balanced: 2 }[s]; }
function defaultAggro(s) { return { aggressive: 0.9, berserker: 1, defensive: 0.3, kiter: 0.6, balanced: 0.6 }[s]; }
function defaultCaution(s) { return { aggressive: 0.2, berserker: 0, defensive: 0.9, kiter: 0.7, balanced: 0.5 }[s]; }

export const BUILTIN_BOTS = [
  { name: "Bruiser", strategy: "aggressive" },
  { name: "Aegis", strategy: "defensive" },
  { name: "Longshot", strategy: "kiter" },
  { name: "Allrounder", strategy: "balanced" },
  { name: "Frenzy", strategy: "berserker" },
].map(validateBot);

// One decision per tick. Pure function of (self, foe, rng draw) => replayable.
export function decide(bot, self, foe, rng, arena) {
  const dist = Math.abs(self.x - foe.x) + Math.abs(self.y - foe.y);
  const { aggression, caution, preferredRange } = bot.params;
  const lowHp = self.hp <= 30;

  if (lowHp && caution > 0.5 && self.energy >= 20 && rng() < caution) return { type: "shield" };
  if (self.energy < 15) return { type: "charge" };

  if (dist <= 3 && self.energy >= 25 && rng() < aggression) return { type: "attack" };

  if (dist > preferredRange) return stepToward(self, foe, arena);
  if (dist < preferredRange && caution > 0.3) return stepAway(self, foe, arena);
  if (self.energy >= 25) return { type: "attack" };
  return { type: "charge" };
}

function stepToward(self, foe, arena) {
  const dx = Math.sign(foe.x - self.x), dy = Math.sign(foe.y - self.y);
  if (Math.abs(foe.x - self.x) >= Math.abs(foe.y - self.y) && dx) return move(dx, 0);
  if (dy) return move(0, dy);
  return move(dx, 0);
}
function stepAway(self, foe, arena) {
  const dx = Math.sign(self.x - foe.x), dy = Math.sign(self.y - foe.y);
  const cand = [move(dx, 0), move(0, dy), move(-dx, 0), move(0, -dy)];
  for (const c of cand) {
    const nx = self.x + c.dx, ny = self.y + c.dy;
    if (nx >= 0 && ny >= 0 && nx < arena.width && ny < arena.height) return c;
  }
  return { type: "shield" };
}
function move(dx, dy) { return { type: "move", dx, dy }; }
