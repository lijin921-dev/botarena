// Built-in deterministic bots: Sprint (low bids, grabs volume), Marge (holds out for
// margin), Taktik (adapts to remaining capacity vs remaining orders) and Zufall-fix
// (fixed-seed pseudo-random). Each also ships a v1/v2 pair for version comparison.
globalThis.BotArena = globalThis.BotArena || {};

// Sprint v2: bid one cent above cost on everything it can carry — win almost every
// contested order, bank 1¢ each, burn capacity fast.
function sprintBid(state) {
  if (state.order.size > state.capacityRemaining) return null;
  const bid = state.cost + 1;
  return bid <= state.order.ceiling ? bid : null;
}
// Sprint v1 (older): two cents above cost — same idea, loses more head-to-heads.
function sprintV1Bid(state) {
  if (state.order.size > state.capacityRemaining) return null;
  const bid = state.cost + 2;
  return bid <= state.order.ceiling ? bid : null;
}

// Marge v2: only bid when the ceiling leaves real margin, and ask for most of it.
// Passes on thin orders so capacity survives for fat ones.
function margeBid(state) {
  if (state.order.size > state.capacityRemaining) return null;
  const headroom = state.order.ceiling - state.cost;
  const wantedProfit = Math.max(5, state.order.size * 2);
  if (headroom < wantedProfit) return null;
  return state.cost + wantedProfit;
}
// Marge v1 (older): greedier — demands at least 7¢ profit, so it passes more often.
function margeV1Bid(state) {
  if (state.order.size > state.capacityRemaining) return null;
  const headroom = state.order.ceiling - state.cost;
  const wantedProfit = Math.max(7, state.order.size * 3);
  if (headroom < wantedProfit) return null;
  return state.cost + wantedProfit;
}

// Taktik v2: adaptive. Compares capacity left with orders left: capacity-rich late in a
// playing -> bid low and spend it; capacity-poor -> demand more profit per unit or pass.
// Also discounts big orders slightly (they drain capacity) and never bids above ceiling.
function taktikBid(state) {
  const size = state.order.size;
  if (size > state.capacityRemaining) return null;
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 1) return null;
  const capacityPerOrder = state.capacityRemaining / state.ordersRemaining;
  let profitPerUnit;
  if (capacityPerOrder >= 2.4) profitPerUnit = 0.4;       // plenty: grab volume cheap
  else if (capacityPerOrder >= 1.6) profitPerUnit = 1.0;  // balanced
  else if (capacityPerOrder >= 1.0) profitPerUnit = 1.8;  // scarce: charge more
  else profitPerUnit = 2.8;                               // very scarce: only fat orders
  if (state.ordersRemaining <= 3) profitPerUnit = Math.min(profitPerUnit, 0.4); // endgame: spend it
  let profit = Math.max(1, Math.round(size * profitPerUnit));
  if (profit > headroom) {
    // Take a thinner profit only when capacity would otherwise go to waste.
    if (capacityPerOrder >= 2.0 || state.ordersRemaining <= 2) profit = headroom;
    else return null;
  }
  return state.cost + profit;
}
// Taktik v1 (older): fixed 3¢ profit target, blind to capacity and the clock.
function taktikV1Bid(state) {
  if (state.order.size > state.capacityRemaining) return null;
  const bid = state.cost + 3;
  return bid <= state.order.ceiling ? bid : null;
}

// Zufall-fix v2: fixed-seed pseudo-random. state.random is derived deterministically
// from (seed, bot, playing, order), so the "random" bids replay exactly. Passes about
// a quarter of orders, otherwise bids somewhere between cost+1 and the ceiling.
function zufallFixBid(state) {
  if (state.order.size > state.capacityRemaining) return null;
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 1) return null;
  if (state.random < 0.25) return null;
  return state.cost + 1 + Math.floor(state.random * headroom) % headroom;
}
// Zufall-fix v1 (older): passes half the time and bids nearer the ceiling.
function zufallFixV1Bid(state) {
  if (state.order.size > state.capacityRemaining) return null;
  const headroom = state.order.ceiling - state.cost;
  if (headroom < 1) return null;
  if (state.random < 0.5) return null;
  return state.cost + Math.max(1, Math.ceil(headroom * (0.5 + state.random / 2)));
}

// The four built-in bots used in the arena and the round-robin leaderboard.
function builtinBots() {
  const define = globalThis.BotArena.botInterfaceDefineBot;
  return [
    define('sprint', 'Sprint', 'Low bids, grabs volume: cost + 1¢ on everything it can carry.', sprintBid),
    define('marge', 'Marge', 'Holds out for margin: passes unless the ceiling leaves ≥5¢ profit.', margeBid),
    define('taktik', 'Taktik', 'Adaptive: prices by remaining capacity vs remaining orders.', taktikBid),
    define('zufall-fix', 'Zufall-fix', 'Fixed-seed pseudo-random bids; replays exactly from the seed.', zufallFixBid),
  ];
}

// Versioned variants for the version-comparison screen (X vs Y, same opponents/seeds).
function builtinBotVersions() {
  const define = globalThis.BotArena.botInterfaceDefineBot;
  return [
    define('sprint-v1', 'Sprint v1', 'cost + 2¢', sprintV1Bid),
    define('sprint-v2', 'Sprint v2', 'cost + 1¢', sprintBid),
    define('marge-v1', 'Marge v1', 'demands ≥7¢ profit', margeV1Bid),
    define('marge-v2', 'Marge v2', 'demands ≥5¢ profit', margeBid),
    define('taktik-v1', 'Taktik v1', 'fixed cost + 3¢', taktikV1Bid),
    define('taktik-v2', 'Taktik v2', 'capacity-aware pricing', taktikBid),
    define('zufall-fix-v1', 'Zufall-fix v1', 'passes 50%, bids high', zufallFixV1Bid),
    define('zufall-fix-v2', 'Zufall-fix v2', 'passes 25%, bids anywhere', zufallFixBid),
  ];
}

function builtinBotById(id) {
  return builtinBots().concat(builtinBotVersions()).find((bot) => bot.id === id) || null;
}

globalThis.BotArena.builtinBots = builtinBots;
globalThis.BotArena.builtinBotVersions = builtinBotVersions;
globalThis.BotArena.builtinBotById = builtinBotById;
