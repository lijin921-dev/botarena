// Duel-log export / import: the complete log (seed, bots, 30 orders, both playings,
// every bid, winner, capacity, score, reason, totals, hash) as JSON text that can be
// downloaded, pasted back, validated and replayed.
globalThis.BotArena = globalThis.BotArena || {};

// Export a duel log as pretty JSON text (for download or copy/paste).
function logExportDuelJSON(log) {
  return JSON.stringify(log, null, 2);
}

// Import duel-log JSON text: parse it, check the shape and rules invariants, and
// verify the embedded hash. Returns {ok, log, hashMatches, errors[]}.
function logImportDuelJSON(text) {
  const errors = [];
  let log = null;
  try {
    log = JSON.parse(text);
  } catch (err) {
    return { ok: false, log: null, hashMatches: false, errors: ['Not valid JSON: ' + err.message] };
  }
  if (!log || log.format !== 'botarena-duel-log') errors.push('format must be "botarena-duel-log"');
  if (!log || !Array.isArray(log.orders) || log.orders.length !== 30) errors.push('orders must list exactly 30 orders');
  if (log && Array.isArray(log.orders)) {
    log.orders.forEach((order, i) => {
      if (!order || !(order.size >= 1 && order.size <= 5)) errors.push('order ' + (i + 1) + ': size must be 1..5');
      if (!order || !(order.ceiling >= 8 && order.ceiling <= 28)) errors.push('order ' + (i + 1) + ': ceiling must be 8..28');
    });
  }
  if (!log || !Array.isArray(log.playings) || log.playings.length !== 2) errors.push('playings must list exactly 2 playings (seats swapped)');
  if (log && Array.isArray(log.playings)) {
    log.playings.forEach((playing, p) => {
      if (!playing || !Array.isArray(playing.steps) || playing.steps.length !== 30) {
        errors.push('playing ' + (p + 1) + ' must list exactly 30 steps');
      }
    });
    if (log.playings.length === 2 && log.botA && log.botB) {
      const swapped = log.playings[0].seatABotId === log.botA.id && log.playings[0].seatBBotId === log.botB.id &&
        log.playings[1].seatABotId === log.botB.id && log.playings[1].seatBBotId === log.botA.id;
      if (!swapped) errors.push('playing 2 must swap the seats of playing 1');
    }
  }
  let hashMatches = false;
  if (log && typeof log.hash === 'string') {
    hashMatches = globalThis.BotArena.duelEngineLogHash(log) === log.hash;
    if (!hashMatches) errors.push('hash mismatch: log content does not match its hash ' + log.hash);
  } else {
    errors.push('log has no hash');
  }
  return { ok: errors.length === 0, log: errors.length === 0 ? log : null, hashMatches, errors };
}

// Re-run an imported log's duel from its seed and bot ids and confirm it reproduces
// exactly (same hash). Returns {reproduced, rerunHash} or null for unknown bots.
function logImportVerifyByRerun(log) {
  const botA = globalThis.BotArena.builtinBotById(log.botA.id);
  const botB = globalThis.BotArena.builtinBotById(log.botB.id);
  if (!botA || !botB) return null;
  const rerun = globalThis.BotArena.duelEngineRunDuel(botA, botB, log.seed);
  return { reproduced: rerun.hash === log.hash, rerunHash: rerun.hash };
}

globalThis.BotArena.logExportDuelJSON = logExportDuelJSON;
globalThis.BotArena.logImportDuelJSON = logImportDuelJSON;
globalThis.BotArena.logImportVerifyByRerun = logImportVerifyByRerun;
