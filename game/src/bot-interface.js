// Bot interface: a bot is a plain JavaScript function bid(visibleState) that returns an
// integer bid in cents, or null / "pass" to pass. It sees only its own visible state —
// the order, its own remaining capacity and score, never the opponent's hidden bid.
globalThis.BotArena = globalThis.BotArena || {};

// The fixed duel rules every bot plays under (shown in the arena header).
function botInterfaceRules() {
  return {
    ordersPerDuel: 30,        // one order sequence has exactly 30 delivery orders
    orderSizeMin: 1,          // each order needs 1..5 capacity units
    orderSizeMax: 5,
    ceilingMinCents: 8,       // each order's price ceiling is 8..28 cents
    ceilingMaxCents: 28,
    costPerCapacityUnit: 3,   // fulfilling costs 3 cents per capacity unit
    startingCapacity: 24,     // each bot starts each playing with 24 capacity
    playingsPerDuel: 2,       // same sequence twice, seats swapped, totals decide
    tieBreakSeat: 'A',        // equal valid bids: Seat A wins (fixed, shown in UI)
  };
}

// Build the visible state handed to one bot for one order. `random` is a deterministic
// number in [0,1) derived from (seed, bot id, playing, order) so a bot may use it as its
// fixed-seed pseudo-random source and still replay bit-for-bit.
function botInterfaceVisibleState(fields) {
  const cost = fields.order.size * botInterfaceRules().costPerCapacityUnit;
  return Object.freeze({
    seed: fields.seed,
    playing: fields.playing,              // 1 or 2 (seats swap in playing 2)
    orderIndex: fields.orderIndex,        // 0..29
    ordersRemaining: 30 - fields.orderIndex, // including the current order
    order: Object.freeze({ size: fields.order.size, ceiling: fields.order.ceiling }),
    cost,                                 // 3 * size; a valid bid must exceed this
    seat: fields.seat,                    // 'A' or 'B' (Seat A wins ties)
    capacityRemaining: fields.capacityRemaining,
    score: fields.score,                  // own profit so far in this playing
    random: fields.random,
  });
}

// Normalise whatever a bot returned: null/undefined/"pass" -> pass (null); anything else
// is kept as submitted so the engine can judge (and log) its validity.
function botInterfaceNormaliseBid(rawBid) {
  if (rawBid === null || rawBid === undefined || rawBid === 'pass') return null;
  return rawBid;
}

// Why a submitted bid is valid or not. Valid: integer, above cost, at most the ceiling,
// and the bot still has enough capacity for the order. Returns {valid, reason}.
function botInterfaceValidateBid(bid, order, capacityRemaining) {
  const cost = order.size * botInterfaceRules().costPerCapacityUnit;
  if (bid === null) return { valid: false, passed: true, reason: 'passed' };
  if (!Number.isInteger(bid)) return { valid: false, passed: false, reason: 'bid ' + bid + ' is not an integer' };
  if (order.size > capacityRemaining) return { valid: false, passed: false, reason: 'needs ' + order.size + ' capacity, only ' + capacityRemaining + ' left' };
  if (bid <= cost) return { valid: false, passed: false, reason: 'bid ' + bid + '¢ is not above cost ' + cost + '¢' };
  if (bid > order.ceiling) return { valid: false, passed: false, reason: 'bid ' + bid + '¢ exceeds ceiling ' + order.ceiling + '¢' };
  return { valid: true, passed: false, reason: 'valid bid ' + bid + '¢ (cost ' + cost + '¢, ceiling ' + order.ceiling + '¢)' };
}

// Register a bot: {id, name, tagline, bid(visibleState) -> integer cents | null}.
function botInterfaceDefineBot(id, name, tagline, bidFunction) {
  if (typeof bidFunction !== 'function') throw new Error('bot ' + id + ': bid must be a function');
  return Object.freeze({ id, name, tagline, bid: bidFunction });
}

globalThis.BotArena.botInterfaceRules = botInterfaceRules;
globalThis.BotArena.botInterfaceVisibleState = botInterfaceVisibleState;
globalThis.BotArena.botInterfaceNormaliseBid = botInterfaceNormaliseBid;
globalThis.BotArena.botInterfaceValidateBid = botInterfaceValidateBid;
globalThis.BotArena.botInterfaceDefineBot = botInterfaceDefineBot;
