// Engine self-test for the sealed-bid BotArena in game/: rules fidelity, determinism,
// round-robin, version comparison and log export/import round-trip. Run:
//   node --test test/botarena-engine.test.js
import test from 'node:test';
import assert from 'node:assert/strict';

import '../game/src/bot-interface.js';
import '../game/src/builtin-bots.js';
import '../game/src/duel-engine.js';
import '../game/src/log-export-import.js';
import '../game/src/leaderboard.js';

const BA = globalThis.BotArena;
const bots = BA.builtinBots();
const byId = (id) => BA.builtinBotById(id);

test('order sequence: exactly 30 orders, size 1..5, ceiling 8..28', () => {
  for (const seed of [1, 7, 42, 2026, 'finals']) {
    const orders = BA.duelEngineGenerateOrders(seed);
    assert.equal(orders.length, 30);
    for (const order of orders) {
      assert.ok(Number.isInteger(order.size) && order.size >= 1 && order.size <= 5);
      assert.ok(Number.isInteger(order.ceiling) && order.ceiling >= 8 && order.ceiling <= 28);
    }
  }
});

test('bid validation: above cost, at most ceiling, capacity enough, integer or pass', () => {
  const validate = BA.botInterfaceValidateBid;
  const order = { size: 3, ceiling: 20 }; // cost 9
  assert.equal(validate(null, order, 24).passed, true);
  assert.equal(validate(9, order, 24).valid, false);   // not above cost
  assert.equal(validate(10, order, 24).valid, true);
  assert.equal(validate(20, order, 24).valid, true);   // at ceiling is allowed
  assert.equal(validate(21, order, 24).valid, false);  // above ceiling
  assert.equal(validate(12.5, order, 24).valid, false);
  assert.equal(validate(12, order, 2).valid, false);   // not enough capacity
});

test('resolution: lowest valid bid wins, tie goes to Seat A, no valid bid -> nobody', () => {
  const resolve = BA.duelEngineResolveOrder;
  const order = { size: 2, ceiling: 20 }; // cost 6
  assert.equal(resolve(order, 10, 12, 24, 24, 'A-bot', 'B-bot').winnerSeat, 'A');
  assert.equal(resolve(order, 12, 10, 24, 24, 'A-bot', 'B-bot').winnerSeat, 'B');
  const tie = resolve(order, 10, 10, 24, 24, 'A-bot', 'B-bot');
  assert.equal(tie.winnerSeat, 'A');
  assert.match(tie.reason, /Seat A/);
  assert.equal(tie.profit, 4); // bid - cost
  assert.equal(resolve(order, null, null, 24, 24, 'A-bot', 'B-bot').winnerSeat, null);
  assert.equal(resolve(order, 6, 25, 24, 24, 'A-bot', 'B-bot').winnerSeat, null); // both invalid
  // Impossible order: size 5 (cost 15), ceiling 12 -> nobody can bid validly.
  assert.equal(resolve({ size: 5, ceiling: 12 }, 13, 14, 24, 24, 'A-bot', 'B-bot').winnerSeat, null);
});

test('duel: same sequence twice, seats swapped, capacity reset to 24, totals decide', () => {
  const log = BA.duelEngineRunDuel(byId('marge'), byId('taktik'), 2026);
  assert.equal(log.playings.length, 2);
  assert.equal(log.playings[0].seatABotId, 'marge');
  assert.equal(log.playings[1].seatABotId, 'taktik'); // swapped
  assert.deepEqual(
    log.playings[0].steps.map((s) => [s.size, s.ceiling]),
    log.playings[1].steps.map((s) => [s.size, s.ceiling]),
  );
  for (const playing of log.playings) {
    assert.equal(playing.steps.length, 30);
    let capA = 24; let capB = 24; let scoreA = 0; let scoreB = 0;
    for (const step of playing.steps) {
      if (step.winnerSeat === 'A') { capA -= step.size; scoreA += step.profit; assert.equal(step.profit, step.bidA - step.cost); }
      if (step.winnerSeat === 'B') { capB -= step.size; scoreB += step.profit; assert.equal(step.profit, step.bidB - step.cost); }
      if (step.winnerSeat === null) assert.equal(step.profit, 0);
      assert.equal(step.capacityA, capA);
      assert.equal(step.capacityB, capB);
      assert.ok(capA >= 0 && capB >= 0);
    }
    assert.equal(playing.scoreA, scoreA);
    assert.equal(playing.scoreB, scoreB);
  }
  assert.equal(log.totals.botA, log.playings[0].scoreA + log.playings[1].scoreB);
  assert.equal(log.totals.botB, log.playings[0].scoreB + log.playings[1].scoreA);
});

test('determinism: same seed + bots -> identical log and hash; other seed differs', () => {
  const a = BA.duelEngineRunDuel(byId('zufall-fix'), byId('taktik'), 42);
  const b = BA.duelEngineRunDuel(byId('zufall-fix'), byId('taktik'), 42);
  assert.deepEqual(a, b);
  assert.equal(a.hash, b.hash);
  assert.equal(a.hash.length, 12);
  const c = BA.duelEngineRunDuel(byId('zufall-fix'), byId('taktik'), 43);
  assert.notEqual(c.hash, a.hash);
});

test('four built-in bots, all deterministic, bids always valid or pass', () => {
  assert.deepEqual(bots.map((bot) => bot.name), ['Sprint', 'Marge', 'Taktik', 'Zufall-fix']);
  for (const bot of bots) {
    const log = BA.duelEngineRunDuel(bot, byId('taktik'), 7);
    for (const playing of log.playings) {
      for (const step of playing.steps) {
        for (const [bid, valid] of [[step.bidA, step.validA], [step.bidB, step.validB]]) {
          assert.ok(bid === null || valid, bot.name + ' submitted invalid bid ' + bid);
        }
      }
    }
  }
});

test('round-robin: every pair, W/D/L and league points 3/1 add up', () => {
  const { rows, matches } = BA.leaderboardRoundRobin(bots, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(matches.length, 6 * 8); // 6 pairs x 8 seeds, each duel both seats
  for (const row of rows) {
    assert.equal(row.played, 24);
    assert.equal(row.wins + row.draws + row.losses, row.played);
    assert.equal(row.leaguePoints, row.wins * 3 + row.draws);
    assert.ok(row.averageScore > 0);
  }
  assert.equal(rows.reduce((sum, r) => sum + r.wins, 0), rows.reduce((sum, r) => sum + r.losses, 0));
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i - 1].leaguePoints >= rows[i].leaguePoints);
});

test('version comparison: same opponents/seeds, delta and changed orders consistent', () => {
  const cmp = BA.compareBotVersions(byId('taktik-v1'), byId('taktik-v2'),
    [byId('sprint'), byId('marge'), byId('zufall-fix')], [42, 43, 44, 45]);
  assert.equal(cmp.perOpponent.length, 3);
  assert.equal(cmp.delta, cmp.totalY - cmp.totalX);
  assert.equal(cmp.totalX, cmp.perOpponent.reduce((s, r) => s + r.scoreX, 0));
  assert.ok(cmp.changedOrders.length > 0);
  for (const change of cmp.changedOrders) {
    assert.ok(change.outcomeX !== change.outcomeY || change.profitX !== change.profitY);
  }
  const same = BA.compareBotVersions(byId('taktik-v2'), byId('taktik-v2'),
    [byId('sprint'), byId('marge'), byId('zufall-fix')], [42]);
  assert.equal(same.delta, 0);
  assert.equal(same.changedOrders.length, 0);
});

test('log export/import round-trip: validates, hash verifies, re-run reproduces', () => {
  const log = BA.duelEngineRunDuel(byId('marge'), byId('taktik'), 2026);
  const text = BA.logExportDuelJSON(log);
  const imported = BA.logImportDuelJSON(text);
  assert.equal(imported.ok, true, imported.errors.join('; '));
  assert.equal(imported.hashMatches, true);
  assert.deepEqual(imported.log, log);
  assert.equal(BA.logImportVerifyByRerun(imported.log).reproduced, true);
  const tampered = BA.logImportDuelJSON(text.replace('"seed": "2026"', '"seed": "2027"'));
  assert.equal(tampered.ok, false);
  assert.equal(BA.logImportDuelJSON('not json').ok, false);
});
