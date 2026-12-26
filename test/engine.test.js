import { test } from "node:test";
import assert from "node:assert/strict";
import { runMatch, verifyReplay, MAX_TICKS } from "../src/engine.js";
import { BUILTIN_BOTS, validateBot } from "../src/bots.js";
import { createRng } from "../src/rng.js";

const [bruiser, aegis, longshot] = BUILTIN_BOTS;

test("deterministic: same bots + seed => identical replay and hash", () => {
  const a = runMatch(bruiser, aegis, "seed-1");
  const b = runMatch(bruiser, aegis, "seed-1");
  assert.equal(a.replayHash, b.replayHash);
  assert.deepEqual(a.frames, b.frames);
  assert.equal(a.winner, b.winner);
});

test("different seed can change the fight", () => {
  const hashes = new Set(["s1", "s2", "s3", "s4", "s5"].map((s) => runMatch(bruiser, longshot, s).replayHash));
  assert.ok(hashes.size > 1);
});

test("replay verifies; tampered replay fails", () => {
  const replay = runMatch(bruiser, aegis, "verify-me");
  assert.equal(verifyReplay(replay).ok, true);
  const tampered = structuredClone(replay);
  tampered.frames[1].fighters[0].hp = 1;
  // hash no longer matches the frames, and re-running exposes it
  assert.notEqual(verifyReplay({ ...tampered, replayHash: "0".repeat(64) }).ok, true);
});

test("matches end with a winner within the tick cap, HP/energy in bounds", () => {
  for (const seed of ["a", "b", "c", "d", "e", "f"]) {
    const r = runMatch(bruiser, longshot, seed);
    assert.ok(["A", "B", "draw"].includes(r.winner));
    assert.ok(r.ticks <= MAX_TICKS);
    assert.equal(r.frames.length, r.ticks + 1);
    for (const frame of r.frames) for (const f of frame.fighters) {
      assert.ok(f.hp >= 0 && f.hp <= 100);
      assert.ok(f.energy >= 0 && f.energy <= 100);
      assert.ok(f.x >= 0 && f.x < 12 && f.y >= 0 && f.y < 12);
    }
  }
});

test("rng is seeded and repeatable", () => {
  const r1 = createRng("x"), r2 = createRng("x");
  assert.deepEqual([r1(), r1(), r1()], [r2(), r2(), r2()]);
});

test("bot validation rejects bad input, fills defaults", () => {
  assert.throws(() => validateBot({ name: "" }));
  assert.throws(() => validateBot({ name: "X", strategy: "cheater" }));
  assert.throws(() => validateBot({ name: "X", params: { preferredRange: 99 } }));
  const bot = validateBot({ name: "X", strategy: "kiter" });
  assert.equal(bot.params.preferredRange, 4);
});
