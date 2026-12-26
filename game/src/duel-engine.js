// Duel engine: generates the 30-order sequence from a seed, plays it twice with seats
// swapped (24 capacity reset each playing), resolves sealed bids — lowest valid bid
// wins, ties go to Seat A — and produces the complete, hash-stamped duel log.
globalThis.BotArena = globalThis.BotArena || {};

// mulberry32: small deterministic PRNG; same seed, same stream, everywhere.
function duelEngineRandom(seedNumber) {
  let a = seedNumber | 0;
  return function nextRandom() {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Turn any seed (number or text) into a stable uint32.
function duelEngineSeedNumber(seed) {
  const text = String(seed);
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Short stable hash (cyrb53, 12 hex chars) of a canonical string — the log hash shown
// next to the seed so a replay can be verified at a glance.
function duelEngineHash(text) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0');
}

// The 30 orders for a seed: size 1..5 capacity units, ceiling 8..28 cents.
function duelEngineGenerateOrders(seed) {
  const random = duelEngineRandom(duelEngineSeedNumber(seed));
  const orders = [];
  for (let i = 0; i < 30; i++) {
    orders.push({ size: 1 + Math.floor(random() * 5), ceiling: 8 + Math.floor(random() * 21) });
  }
  return orders;
}

// Deterministic per-bot random in [0,1) for one order (feeds Zufall-fix via the
// visible state; depends on bot id, not seat, so seat swaps stay fair).
function duelEngineBotRandom(seed, botId, playing, orderIndex) {
  const key = String(seed) + '|' + botId + '|' + playing + '|' + orderIndex;
  return duelEngineRandom(duelEngineSeedNumber(key))();
}

// Resolve one order from the two sealed bids. Returns winner seat ('A'|'B'|null),
// profit, and a human-readable reason (used by Arena and Replay "why" panels).
function duelEngineResolveOrder(order, bidA, bidB, capacityA, capacityB, nameA, nameB) {
  const validate = globalThis.BotArena.botInterfaceValidateBid;
  const a = validate(bidA, order, capacityA);
  const b = validate(bidB, order, capacityB);
  const cost = order.size * 3;
  let winnerSeat = null;
  let reason;
  if (a.valid && b.valid) {
    if (bidA < bidB) { winnerSeat = 'A'; reason = nameA + ' wins: ' + bidA + '¢ is the lowest valid bid (beats ' + bidB + '¢).'; }
    else if (bidB < bidA) { winnerSeat = 'B'; reason = nameB + ' wins: ' + bidB + '¢ is the lowest valid bid (beats ' + bidA + '¢).'; }
    else { winnerSeat = 'A'; reason = 'Tie at ' + bidA + '¢ — Seat A has fixed priority, so ' + nameA + ' wins.'; }
  } else if (a.valid) {
    winnerSeat = 'A';
    reason = nameA + ' wins with the only valid bid (' + bidA + '¢); ' + nameB + ' ' + b.reason + '.';
  } else if (b.valid) {
    winnerSeat = 'B';
    reason = nameB + ' wins with the only valid bid (' + bidB + '¢); ' + nameA + ' ' + a.reason + '.';
  } else {
    reason = 'No valid bid — order goes to nobody. ' + nameA + ' ' + a.reason + '; ' + nameB + ' ' + b.reason +
      (order.ceiling <= cost ? ' (ceiling ' + order.ceiling + '¢ never beats cost ' + cost + '¢)' : '') + '.';
  }
  const winningBid = winnerSeat === 'A' ? bidA : winnerSeat === 'B' ? bidB : null;
  return {
    winnerSeat,
    winningBid,
    profit: winningBid === null ? 0 : winningBid - cost,
    validA: a.valid, validB: b.valid,
    reason,
  };
}

// Play the 30 orders once: seatA/seatB are bot objects, both start at 24 capacity.
function duelEnginePlayOnce(seed, orders, seatABot, seatBBot, playing) {
  const visibleState = globalThis.BotArena.botInterfaceVisibleState;
  const normalise = globalThis.BotArena.botInterfaceNormaliseBid;
  let capacityA = 24;
  let capacityB = 24;
  let scoreA = 0;
  let scoreB = 0;
  const steps = [];
  for (let i = 0; i < orders.length; i++) {
    const order = orders[i];
    const stateA = visibleState({ seed, playing, orderIndex: i, order, seat: 'A', capacityRemaining: capacityA, score: scoreA, random: duelEngineBotRandom(seed, seatABot.id, playing, i) });
    const stateB = visibleState({ seed, playing, orderIndex: i, order, seat: 'B', capacityRemaining: capacityB, score: scoreB, random: duelEngineBotRandom(seed, seatBBot.id, playing, i) });
    const bidA = normalise(seatABot.bid(stateA));
    const bidB = normalise(seatBBot.bid(stateB));
    const resolved = duelEngineResolveOrder(order, bidA, bidB, capacityA, capacityB, seatABot.name, seatBBot.name);
    if (resolved.winnerSeat === 'A') { capacityA -= order.size; scoreA += resolved.profit; }
    if (resolved.winnerSeat === 'B') { capacityB -= order.size; scoreB += resolved.profit; }
    steps.push({
      playing, orderIndex: i, size: order.size, ceiling: order.ceiling, cost: order.size * 3,
      bidA, bidB, validA: resolved.validA, validB: resolved.validB,
      winnerSeat: resolved.winnerSeat,
      winnerBotId: resolved.winnerSeat === 'A' ? seatABot.id : resolved.winnerSeat === 'B' ? seatBBot.id : null,
      profit: resolved.profit,
      capacityA, capacityB, scoreA, scoreB,
      reason: resolved.reason,
    });
  }
  return { playing, seatABotId: seatABot.id, seatBBotId: seatBBot.id, steps, scoreA, scoreB, capacityA, capacityB };
}

// A full duel: same order sequence twice, seats swapped, capacity reset to 24 each
// playing. Higher combined profit wins; equal totals draw. Returns the complete log.
function duelEngineRunDuel(botA, botB, seed) {
  const orders = duelEngineGenerateOrders(seed);
  const first = duelEnginePlayOnce(seed, orders, botA, botB, 1);
  const second = duelEnginePlayOnce(seed, orders, botB, botA, 2);
  const totalA = first.scoreA + second.scoreB;
  const totalB = first.scoreB + second.scoreA;
  const log = {
    format: 'botarena-duel-log',
    version: 1,
    seed: String(seed),
    botA: { id: botA.id, name: botA.name },
    botB: { id: botB.id, name: botB.name },
    tieBreakSeat: 'A',
    orders,
    playings: [first, second],
    totals: { botA: totalA, botB: totalB },
    winnerBotId: totalA > totalB ? botA.id : totalB > totalA ? botB.id : null,
    result: totalA > totalB ? botA.name + ' wins ' + totalA + '¢ : ' + totalB + '¢'
      : totalB > totalA ? botB.name + ' wins ' + totalB + '¢ : ' + totalA + '¢'
      : 'Draw ' + totalA + '¢ : ' + totalB + '¢',
  };
  log.hash = duelEngineLogHash(log);
  return log;
}

// Canonical hash of a duel log (everything except the hash field itself).
function duelEngineLogHash(log) {
  const copy = Object.assign({}, log);
  delete copy.hash;
  return duelEngineHash(JSON.stringify(copy)).slice(0, 12);
}

globalThis.BotArena.duelEngineGenerateOrders = duelEngineGenerateOrders;
globalThis.BotArena.duelEngineResolveOrder = duelEngineResolveOrder;
globalThis.BotArena.duelEngineRunDuel = duelEngineRunDuel;
globalThis.BotArena.duelEngineLogHash = duelEngineLogHash;
globalThis.BotArena.duelEngineHash = duelEngineHash;
