import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../src/server.js";

let server, base;
before(async () => {
  server = createApp();
  await new Promise((r) => server.listen(0, r));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

async function call(path, opts = {}) {
  const res = await fetch(base + path, {
    headers: { "content-type": "application/json" }, ...opts,
  });
  return { status: res.status, body: await res.json().catch(() => ({})) };
}
const post = (path, data) => call(path, { method: "POST", body: JSON.stringify(data) });

test("health + builtin bots + homepage", async () => {
  assert.equal((await call("/api/health")).body.ok, true);
  const { body } = await call("/api/bots");
  assert.ok(body.bots.length >= 5);
  const home = await fetch(base + "/");
  assert.match(await home.text(), /BotArena/);
});

test("submit bot, duplicate name rejected, invalid strategy rejected", async () => {
  const ok = await post("/api/bots", { name: "Tester", strategy: "kiter", params: { aggression: 0.7 } });
  assert.equal(ok.status, 201);
  assert.equal((await post("/api/bots", { name: "Tester" })).status, 409);
  assert.equal((await post("/api/bots", { name: "Bad", strategy: "nope" })).status, 400);
});

test("match flow: create, fetch, replay, verify, leaderboard moves", async () => {
  const created = await post("/api/matches", { botA: "Tester", botB: "Bruiser", seed: "api-1" });
  assert.equal(created.status, 201);
  const m = created.body.match;
  assert.ok(["Tester", "Bruiser", "draw"].includes(m.winner));
  assert.equal((await call(`/api/matches/${m.id}`)).body.match.id, m.id);
  const replay = (await call(`/api/matches/${m.id}/replay`)).body.replay;
  assert.equal(replay.replayHash, m.replayHash);
  assert.equal(replay.frames.length, m.ticks + 1);
  assert.equal((await post(`/api/matches/${m.id}/verify`, {})).body.ok, true);
  const board = (await call("/api/leaderboard")).body.leaderboard;
  assert.ok(board[0].rating >= board.at(-1).rating);
  assert.ok(board.some((b) => b.name === "Tester" && b.played === 1));
});

test("same seed via API reproduces the same hash; errors are clean", async () => {
  const a = (await post("/api/matches", { botA: "Aegis", botB: "Frenzy", seed: "dup" })).body.match;
  const b = (await post("/api/matches", { botA: "Aegis", botB: "Frenzy", seed: "dup" })).body.match;
  assert.equal(a.replayHash, b.replayHash);
  assert.equal((await post("/api/matches", { botA: "Ghost", botB: "Aegis" })).status, 404);
  assert.equal((await post("/api/matches", { botA: "Aegis", botB: "Aegis" })).status, 400);
  assert.equal((await call("/api/matches/nope")).status, 404);
});

test("tournament runs round-robin", async () => {
  const { status, body } = await post("/api/tournament", { seed: "t1" });
  assert.equal(status, 201);
  const n = body.leaderboard.length;
  assert.equal(body.matches.length, (n * (n - 1)) / 2);
});
