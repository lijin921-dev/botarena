// Leaderboard and version comparison, both driven by the real duel engine:
// round-robin over all built-in bots (each duel already plays both seats), and
// version X vs version Y against the same three opponents on the same seeds.
globalThis.BotArena = globalThis.BotArena || {};

// Round-robin: every pair duels on every seed. League points 3 win / 1 draw / 0 loss.
// Returns {rows: [{bot, played, wins, draws, losses, leaguePoints, totalScore,
// averageScore}], matches: [{botAId, botBId, seed, totalA, totalB, winnerBotId, hash}]}.
function leaderboardRoundRobin(bots, seeds) {
  const runDuel = globalThis.BotArena.duelEngineRunDuel;
  const table = new Map(bots.map((bot) => [bot.id, {
    bot, played: 0, wins: 0, draws: 0, losses: 0, leaguePoints: 0, totalScore: 0, averageScore: 0,
  }]));
  const matches = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = i + 1; j < bots.length; j++) {
      for (const seed of seeds) {
        const log = runDuel(bots[i], bots[j], seed);
        const rowA = table.get(bots[i].id);
        const rowB = table.get(bots[j].id);
        rowA.played++; rowB.played++;
        rowA.totalScore += log.totals.botA;
        rowB.totalScore += log.totals.botB;
        if (log.winnerBotId === bots[i].id) { rowA.wins++; rowB.losses++; rowA.leaguePoints += 3; }
        else if (log.winnerBotId === bots[j].id) { rowB.wins++; rowA.losses++; rowB.leaguePoints += 3; }
        else { rowA.draws++; rowB.draws++; rowA.leaguePoints += 1; rowB.leaguePoints += 1; }
        matches.push({
          botAId: bots[i].id, botBId: bots[j].id, seed: String(seed),
          totalA: log.totals.botA, totalB: log.totals.botB,
          winnerBotId: log.winnerBotId, hash: log.hash,
        });
      }
    }
  }
  const rows = Array.from(table.values());
  rows.forEach((row) => { row.averageScore = row.played ? row.totalScore / row.played : 0; });
  rows.sort((x, y) => y.leaguePoints - x.leaguePoints || y.averageScore - x.averageScore || x.bot.name.localeCompare(y.bot.name));
  return { rows, matches, seeds: seeds.map(String) };
}

// Which side took a step, from the version-under-test's point of view.
function compareStepOutcome(step, versionBotId, opponentId) {
  if (step.winnerBotId === versionBotId) return 'version';
  if (step.winnerBotId === opponentId) return 'opponent';
  return 'nobody';
}

// Version comparison: X and Y each duel the same opponents on the same seeds.
// Returns per-opponent totals/deltas/results plus every order whose outcome changed.
function compareBotVersions(versionX, versionY, opponents, seeds) {
  const runDuel = globalThis.BotArena.duelEngineRunDuel;
  const perOpponent = [];
  const changedOrders = [];
  let totalX = 0;
  let totalY = 0;
  for (const opponent of opponents) {
    const row = {
      opponent, seeds: seeds.map(String),
      scoreX: 0, scoreY: 0, opponentVsX: 0, opponentVsY: 0,
      winsX: 0, drawsX: 0, lossesX: 0, winsY: 0, drawsY: 0, lossesY: 0,
    };
    for (const seed of seeds) {
      const logX = runDuel(versionX, opponent, seed);
      const logY = runDuel(versionY, opponent, seed);
      row.scoreX += logX.totals.botA; row.opponentVsX += logX.totals.botB;
      row.scoreY += logY.totals.botA; row.opponentVsY += logY.totals.botB;
      if (logX.winnerBotId === versionX.id) row.winsX++; else if (logX.winnerBotId === opponent.id) row.lossesX++; else row.drawsX++;
      if (logY.winnerBotId === versionY.id) row.winsY++; else if (logY.winnerBotId === opponent.id) row.lossesY++; else row.drawsY++;
      for (let p = 0; p < 2; p++) {
        for (let i = 0; i < 30; i++) {
          const stepX = logX.playings[p].steps[i];
          const stepY = logY.playings[p].steps[i];
          const outcomeX = compareStepOutcome(stepX, versionX.id, opponent.id);
          const outcomeY = compareStepOutcome(stepY, versionY.id, opponent.id);
          const profitX = outcomeX === 'version' ? stepX.profit : 0;
          const profitY = outcomeY === 'version' ? stepY.profit : 0;
          if (outcomeX !== outcomeY || profitX !== profitY) {
            changedOrders.push({
              opponentName: opponent.name, seed: String(seed), playing: p + 1, orderIndex: i,
              size: stepX.size, ceiling: stepX.ceiling,
              bidX: p === 0 ? stepX.bidA : stepX.bidB,
              bidY: p === 0 ? stepY.bidA : stepY.bidB,
              outcomeX, outcomeY, profitX, profitY,
            });
          }
        }
      }
    }
    row.delta = row.scoreY - row.scoreX;
    totalX += row.scoreX;
    totalY += row.scoreY;
    perOpponent.push(row);
  }
  return { versionX, versionY, perOpponent, changedOrders, totalX, totalY, delta: totalY - totalX, seeds: seeds.map(String) };
}

globalThis.BotArena.leaderboardRoundRobin = leaderboardRoundRobin;
globalThis.BotArena.compareBotVersions = compareBotVersions;
