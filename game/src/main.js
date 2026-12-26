// BotArena screens: Arena (live duel), Replay (step a finished duel, seed + hash big),
// Leaderboard (round-robin), Compare versions (X vs Y, same opponents/seeds) and
// Developer (bot interface, log export/import, try your own bot). All driven by the
// real duel engine; ?shot=arena|replay|leaderboard|compare&seed=N opens a screen
// pre-staged for screenshots.
(function botArenaMain() {
  'use strict';
  const BA = globalThis.BotArena;
  const bots = BA.builtinBots();
  const versions = BA.builtinBotVersions();
  const params = new URLSearchParams(location.search);
  const shot = params.get('shot');
  const startSeed = params.get('seed') || '2026';

  const state = {
    view: ['arena', 'replay', 'leaderboard', 'compare', 'developer'].includes(shot) ? shot
      : (params.get('view') || 'arena'),
    arena: { botAId: params.get('a') || 'marge', botBId: params.get('b') || 'taktik', seed: startSeed, log: null, step: 0, timer: null },
    replay: { botAId: params.get('a') || 'marge', botBId: params.get('b') || 'taktik', seed: startSeed, log: null, step: 0, timer: null, imported: false },
    leaderboard: { baseSeed: 1, result: null },
    compare: { xId: 'taktik-v1', yId: 'taktik-v2', opponentIds: ['sprint', 'marge', 'zufall-fix'], baseSeed: 42, result: null },
    developer: { status: '', statusOk: true, tryResult: '' },
  };
  if (shot === 'arena') state.arena.step = Number(params.get('step') || 41);
  if (shot === 'replay') state.replay.step = Number(params.get('step') || 47);

  const viewEl = document.getElementById('view');
  const esc = (text) => String(text).replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  const botById = (id) => BA.builtinBotById(id) || bots[0];
  const flatSteps = (log) => log.playings[0].steps.concat(log.playings[1].steps);
  const bidText = (bid) => (bid === null || bid === undefined ? 'pass' : bid + '¢');

  function setChip(seed, hash) {
    document.getElementById('chip-seed').textContent = seed;
    document.getElementById('chip-hash').textContent = hash;
  }
  function options(list, selectedId) {
    return list.map((bot) => '<option value="' + bot.id + '"' + (bot.id === selectedId ? ' selected' : '') + '>' + esc(bot.name) + '</option>').join('');
  }
  function stopTimers() {
    ['arena', 'replay'].forEach((key) => {
      if (state[key].timer) { clearInterval(state[key].timer); state[key].timer = null; }
    });
  }

  // Running totals + capacities after `step` revealed orders, by bot identity.
  function progressAt(log, step) {
    const steps = flatSteps(log);
    let scoreA = 0;
    let scoreB = 0;
    for (let i = 0; i < step; i++) {
      if (steps[i].winnerBotId === log.botA.id) scoreA += steps[i].profit;
      if (steps[i].winnerBotId === log.botB.id) scoreB += steps[i].profit;
    }
    const playingIndex = step === 0 ? 0 : Math.min(1, Math.floor((step - 1) / 30));
    const last = step === 0 ? null : steps[step - 1];
    const seatAId = log.playings[playingIndex].seatABotId;
    let capacityA = 24;
    let capacityB = 24;
    if (last && last.playing === playingIndex + 1) {
      capacityA = seatAId === log.botA.id ? last.capacityA : last.capacityB;
      capacityB = seatAId === log.botA.id ? last.capacityB : last.capacityA;
    }
    return { scoreA, scoreB, capacityA, capacityB, playingIndex, seatAId, last };
  }

  function botCard(log, side, progress, finalStep) {
    const isA = side === 'A';
    const known = BA.builtinBotById(isA ? log.botA.id : log.botB.id);
    const bot = known || { id: isA ? log.botA.id : log.botB.id, name: isA ? log.botA.name : log.botB.name, tagline: 'Imported / custom bot' };
    const seat = progress.seatAId === bot.id ? 'Seat A · tie priority' : 'Seat B';
    const score = isA ? progress.scoreA : progress.scoreB;
    const capacity = isA ? progress.capacityA : progress.capacityB;
    const isWinner = finalStep && log.winnerBotId === bot.id;
    return '<div class="bot-card ' + (isA ? 'seat-a' : 'seat-b') + (isWinner ? ' winner' : '') + '">' +
      '<div class="seat">' + seat.toUpperCase() + (isWinner ? ' · ★ WINNER' : '') + '</div>' +
      '<div class="name">' + esc(bot.name) + '</div>' +
      '<div class="tagline">' + esc(bot.tagline) + '</div>' +
      '<div class="big-score">' + score + '¢ <small>running profit</small></div>' +
      '<div class="capbar"><div style="width:' + (capacity / 24 * 100) + '%"></div></div>' +
      '<div class="cap-label">Capacity left <b>' + capacity + ' / 24</b> (playing ' + (progress.playingIndex + 1) + ')</div></div>';
  }

  function logTable(log, step, revealAll, height) {
    const steps = flatSteps(log);
    const nameOf = (id) => (id === log.botA.id ? log.botA.name : id === log.botB.id ? log.botB.name : '—');
    let rows = '';
    steps.forEach((s, i) => {
      const revealed = revealAll || i < step;
      const cls = i === step - 1 ? 'current' : revealed ? '' : 'future';
      const seatAName = nameOf(log.playings[s.playing - 1].seatABotId);
      const seatBName = nameOf(log.playings[s.playing - 1].seatBBotId);
      const winner = !revealed ? '<span class="badge none">sealed</span>'
        : s.winnerSeat === null ? '<span class="badge none">nobody</span>'
        : '<span class="badge ' + (s.winnerBotId === log.botA.id ? 'a' : 'b') + '">' + esc(nameOf(s.winnerBotId)) + ' +' + s.profit + '¢</span>';
      rows += '<tr class="' + cls + '" data-row="' + i + '">' +
        '<td>' + s.playing + '</td><td class="num">' + (s.orderIndex + 1) + '</td>' +
        '<td class="num">' + s.size + '</td><td class="num">' + s.ceiling + '¢</td><td class="num">' + s.cost + '¢</td>' +
        '<td class="num">' + (revealed ? bidText(s.bidA) : '•••') + '</td>' +
        '<td class="num">' + (revealed ? bidText(s.bidB) : '•••') + '</td>' +
        '<td>' + winner + '</td>' +
        '<td class="num">' + (revealed ? s.capacityA + ' / ' + s.capacityB : '—') + '</td>' +
        '<td class="num">' + (revealed ? s.scoreA + '¢ : ' + s.scoreB + '¢' : '—') + '</td>' +
        '<td class="kv">' + esc(seatAName) + ' (A) vs ' + esc(seatBName) + ' (B)</td></tr>';
    });
    return '<div class="scroll-box" id="log-scroll" style="max-height:' + (height || 280) + 'px"><table class="log"><thead><tr>' +
      '<th>Play</th><th class="num">Order</th><th class="num">Size</th><th class="num">Ceiling</th><th class="num">Cost</th>' +
      '<th class="num">Bid · Seat A</th><th class="num">Bid · Seat B</th><th>Winner</th>' +
      '<th class="num">Capacity A/B</th><th class="num">Score A:B</th><th>Seats</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  }

  function scrollToCurrent(step) {
    const box = document.getElementById('log-scroll');
    if (!box || step < 1) return;
    const row = box.querySelector('[data-row="' + (step - 1) + '"]');
    if (row) box.scrollTop = Math.max(0, row.offsetTop - box.clientHeight / 2);
  }

  function duelControls(prefix, cfg, extraButtons) {
    return '<div class="controls">' +
      '<label>Bot A<select id="' + prefix + '-a">' + options(bots, cfg.botAId) + '</select></label>' +
      '<label>Bot B<select id="' + prefix + '-b">' + options(bots, cfg.botBId) + '</select></label>' +
      '<label>Seed<input class="seed-input" id="' + prefix + '-seed" type="text" value="' + esc(cfg.seed) + '"></label>' +
      extraButtons + '</div>';
  }
  function stepButtons(prefix, cfg) {
    const playing = !!cfg.timer;
    return '<button class="ghost" id="' + prefix + '-back"' + (cfg.step <= 0 ? ' disabled' : '') + '>◀ Step back</button>' +
      '<button class="action" id="' + prefix + '-play">' + (playing ? '❚❚ Pause' : '▶ Play') + '</button>' +
      '<button class="ghost" id="' + prefix + '-forward"' + (cfg.step >= 60 ? ' disabled' : '') + '>Step forward ▶</button>' +
      '<span class="kv">Order <b>' + cfg.step + ' / 60</b> revealed</span>';
  }
  function wireDuelControls(prefix, cfg, rerun) {
    const read = () => {
      cfg.botAId = document.getElementById(prefix + '-a').value;
      cfg.botBId = document.getElementById(prefix + '-b').value;
      cfg.seed = document.getElementById(prefix + '-seed').value.trim() || '2026';
    };
    document.getElementById(prefix + '-new').addEventListener('click', () => { read(); rerun(true); });
    document.getElementById(prefix + '-back').addEventListener('click', () => { cfg.step = Math.max(0, cfg.step - 1); render(); });
    document.getElementById(prefix + '-forward').addEventListener('click', () => { cfg.step = Math.min(60, cfg.step + 1); render(); });
    document.getElementById(prefix + '-play').addEventListener('click', () => {
      if (cfg.timer) { clearInterval(cfg.timer); cfg.timer = null; render(); return; }
      if (cfg.step >= 60) cfg.step = 0;
      cfg.timer = setInterval(() => {
        cfg.step = Math.min(60, cfg.step + 1);
        if (cfg.step >= 60) { clearInterval(cfg.timer); cfg.timer = null; }
        render();
      }, 650);
      render();
    });
  }

  // ---- Screen 1: Arena (live duel) ----
  function renderArena() {
    const cfg = state.arena;
    if (!cfg.log) cfg.log = BA.duelEngineRunDuel(botById(cfg.botAId), botById(cfg.botBId), cfg.seed);
    const log = cfg.log;
    setChip(log.seed, log.hash);
    const progress = progressAt(log, cfg.step);
    const steps = flatSteps(log);
    const current = cfg.step > 0 ? steps[cfg.step - 1] : null;
    const next = cfg.step < 60 ? steps[cfg.step] : null;
    const seatName = (seat) => {
      const id = seat === 'A' ? log.playings[progress.playingIndex].seatABotId : log.playings[progress.playingIndex].seatBBotId;
      return id === log.botA.id ? log.botA.name : log.botB.name;
    };
    const orderCard = cfg.step >= 60
      ? '<div class="where">Duel complete · both playings</div><div class="order-main">🏁 ' + esc(log.result) + '</div>' +
        '<div class="order-sub">Seed ' + esc(log.seed) + ' · log hash ' + log.hash + '<br>Open Replay to step through why every order was won or lost.</div>'
      : '<div class="where">Playing ' + (progress.playingIndex + 1) + ' of 2 · Order ' + ((current ? current.orderIndex : next.orderIndex) + 1) + ' of 30' +
        (progress.playingIndex === 1 ? ' · seats swapped' : '') + '</div>' +
        (current
          ? '<div class="order-main">Size ' + current.size + ' · ceiling ' + current.ceiling + '¢ · cost ' + current.cost + '¢</div>' +
            '<div class="bids"><span>' + esc(seatName('A')) + ' (A)<b>' + bidText(current.bidA) + '</b></span>' +
            '<span>' + esc(seatName('B')) + ' (B)<b>' + bidText(current.bidB) + '</b></span></div>' +
            '<div class="verdict">' + esc(current.reason) + '</div>'
          : '<div class="order-main">Size ' + next.size + ' · ceiling ' + next.ceiling + '¢ · cost ' + next.cost + '¢</div>' +
            '<div class="order-sub">Sealed bids hidden. Press Play or Step forward to reveal order 1.<br>Tie at equal bids → Seat A wins.</div>');
    viewEl.innerHTML = '<section class="panel">' +
      '<h2 class="screen-title">⚔ Arena — live duel</h2>' +
      '<p class="screen-sub">Pick two bots and a seed. The same 30 orders are played twice with seats swapped; capacity resets to 24 each playing. Lowest valid bid wins each order.</p>' +
      duelControls('arena', cfg, '<button class="action" id="arena-new">↻ New duel</button>' + stepButtons('arena', cfg)) +
      '<div class="scoreboard">' + botCard(log, 'A', progress, cfg.step >= 60) +
      '<div class="order-card">' + orderCard + '</div>' + botCard(log, 'B', progress, cfg.step >= 60) + '</div>' +
      '<div class="progress"><div style="width:' + (cfg.step / 60 * 100) + '%"></div></div>' +
      logTable(log, cfg.step, false) + '</section>';
    wireDuelControls('arena', cfg, () => {
      cfg.log = BA.duelEngineRunDuel(botById(cfg.botAId), botById(cfg.botBId), cfg.seed);
      cfg.step = 0;
      render();
    });
    scrollToCurrent(cfg.step);
  }

  // ---- Screen 2: Replay (finished duel from a seed, step by step, why panel) ----
  function renderReplay() {
    const cfg = state.replay;
    if (!cfg.log) cfg.log = BA.duelEngineRunDuel(botById(cfg.botAId), botById(cfg.botBId), cfg.seed);
    const log = cfg.log;
    setChip(log.seed, log.hash);
    const progress = progressAt(log, cfg.step);
    const steps = flatSteps(log);
    const current = cfg.step > 0 ? steps[cfg.step - 1] : null;
    const why = current
      ? '<b>Why:</b> Playing ' + current.playing + ', order ' + (current.orderIndex + 1) + ' — size ' + current.size +
        ', ceiling ' + current.ceiling + '¢, cost ' + current.cost + '¢. ' + esc(current.reason) +
        ' Capacity now A ' + current.capacityA + ' / B ' + current.capacityB +
        '; playing score A ' + current.scoreA + '¢ : B ' + current.scoreB + '¢.'
      : '<b>Why:</b> step forward to reveal each sealed bid and the reason it won or lost. ' +
        'Valid = integer above cost, at most the ceiling, capacity enough. Lowest valid bid wins; ties go to Seat A.';
    viewEl.innerHTML = '<section class="panel">' +
      '<h2 class="screen-title">↺ Replay — ' + esc(log.botA.name) + ' vs ' + esc(log.botB.name) + (cfg.imported ? ' (imported log)' : '') + '</h2>' +
      '<p class="screen-sub">A finished duel reopened from its seed. Same seed + same bots always reproduce this exact log — check the hash.</p>' +
      '<div class="big-seed-hash"><div class="cell"><div class="label">SEED</div><div class="value">' + esc(log.seed) + '</div></div>' +
      '<div class="cell"><div class="label">LOG HASH</div><div class="value">' + log.hash + '</div></div>' +
      '<div class="cell"><div class="label">RESULT</div><div class="value" style="font-size:34px;padding-top:14px">' + esc(log.result) + '</div></div></div>' +
      duelControls('replay', cfg, '<button class="action" id="replay-new">↺ Open replay</button>' + stepButtons('replay', cfg)) +
      '<div class="scoreboard">' + botCard(log, 'A', progress, cfg.step >= 60) +
      '<div class="order-card"><div class="where">Playing ' + (progress.playingIndex + 1) + ' of 2' + (progress.playingIndex === 1 ? ' · seats swapped' : '') + '</div>' +
      '<div class="order-main">' + (current ? 'Order ' + (current.orderIndex + 1) + ' · size ' + current.size + ' · ceiling ' + current.ceiling + '¢' : 'Ready') + '</div>' +
      '<div class="order-sub">Running total<br><b style="font-size:26px;color:#fff">' + progress.scoreA + '¢ : ' + progress.scoreB + '¢</b></div></div>' +
      botCard(log, 'B', progress, cfg.step >= 60) + '</div>' +
      '<div class="why-box">' + why + '</div>' +
      logTable(log, cfg.step, false, 185) + '</section>';
    wireDuelControls('replay', cfg, () => {
      cfg.imported = false;
      cfg.log = BA.duelEngineRunDuel(botById(cfg.botAId), botById(cfg.botBId), cfg.seed);
      cfg.step = 0;
      render();
    });
    scrollToCurrent(cfg.step);
  }

  // ---- Screen 3: Leaderboard (round-robin, both seats via the duel format) ----
  function renderLeaderboard() {
    const cfg = state.leaderboard;
    const seeds = Array.from({ length: 8 }, (_, i) => cfg.baseSeed + i);
    if (!cfg.result) cfg.result = BA.leaderboardRoundRobin(bots, seeds);
    const result = cfg.result;
    setChip(seeds[0] + '–' + seeds[seeds.length - 1], BA.duelEngineHash(JSON.stringify(result.matches)).slice(0, 12));
    const medals = ['🥇', '🥈', '🥉', '4.'];
    const rows = result.rows.map((row, i) =>
      '<tr' + (i === 0 ? ' class="current"' : '') + '><td style="font-size:20px">' + medals[i] + '</td>' +
      '<td style="font-size:19px;font-weight:800">' + esc(row.bot.name) + '</td>' +
      '<td class="kv">' + esc(row.bot.tagline) + '</td>' +
      '<td class="num">' + row.played + '</td><td class="num">' + row.wins + '</td><td class="num">' + row.draws + '</td><td class="num">' + row.losses + '</td>' +
      '<td class="num" style="font-size:20px;font-weight:900;color:#ffd166">' + row.leaguePoints + '</td>' +
      '<td class="num">' + row.averageScore.toFixed(1) + '¢</td></tr>').join('');
    const pairRows = [];
    for (let i = 0; i < bots.length; i++) for (let j = i + 1; j < bots.length; j++) {
      const ms = result.matches.filter((m) => m.botAId === bots[i].id && m.botBId === bots[j].id);
      const winsI = ms.filter((m) => m.winnerBotId === bots[i].id).length;
      const winsJ = ms.filter((m) => m.winnerBotId === bots[j].id).length;
      const draws = ms.length - winsI - winsJ;
      const avgI = ms.reduce((sum, m) => sum + m.totalA, 0) / ms.length;
      const avgJ = ms.reduce((sum, m) => sum + m.totalB, 0) / ms.length;
      pairRows.push('<tr><td><b>' + esc(bots[i].name) + '</b> vs <b>' + esc(bots[j].name) + '</b></td>' +
        '<td class="num">' + winsI + 'W · ' + draws + 'D · ' + winsJ + 'L</td>' +
        '<td class="num">' + avgI.toFixed(1) + '¢ : ' + avgJ.toFixed(1) + '¢ avg</td></tr>');
    }
    viewEl.innerHTML = '<section class="panel">' +
      '<h2 class="screen-title">🏆 Leaderboard — round-robin league</h2>' +
      '<p class="screen-sub">Every built-in bot duels every other on seeds ' + seeds.join(', ') +
      ' (' + result.matches.length + ' duels; each duel plays the same 30 orders twice with seats swapped). League points: 3 win · 1 draw · 0 loss.</p>' +
      '<div class="controls"><label>First seed<input class="seed-input" id="lb-seed" type="number" value="' + cfg.baseSeed + '"></label>' +
      '<button class="action" id="lb-run">↻ Re-run league (8 seeds)</button></div>' +
      '<div class="scroll-box"><table class="log"><thead><tr><th>#</th><th>Bot</th><th>Strategy</th>' +
      '<th class="num">Played</th><th class="num">W</th><th class="num">D</th><th class="num">L</th>' +
      '<th class="num">League pts</th><th class="num">Avg score / duel</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<h3 style="margin:16px 0 8px">Head-to-head (both seats, ' + seeds.length + ' seeds each)</h3>' +
      '<div class="scroll-box"><table class="log"><tbody>' + pairRows.join('') + '</tbody></table></div></section>';
    document.getElementById('lb-run').addEventListener('click', () => {
      cfg.baseSeed = Number(document.getElementById('lb-seed').value) || 1;
      cfg.result = null;
      render();
    });
  }

  // ---- Screen 4: Version comparison (X vs Y, same 3 opponents, same seeds) ----
  function renderCompare() {
    const cfg = state.compare;
    const seeds = [0, 1, 2, 3].map((i) => cfg.baseSeed + i);
    if (!cfg.result) {
      cfg.result = BA.compareBotVersions(botById(cfg.xId), botById(cfg.yId), cfg.opponentIds.map(botById), seeds);
    }
    const result = cfg.result;
    setChip(seeds[0] + '–' + seeds[3], BA.duelEngineHash(JSON.stringify(result.changedOrders)).slice(0, 12));
    const wdl = (w, d, l) => w + 'W · ' + d + 'D · ' + l + 'L';
    const rows = result.perOpponent.map((row) =>
      '<tr><td style="font-size:18px;font-weight:800">' + esc(row.opponent.name) + '</td>' +
      '<td class="num">' + row.scoreX + '¢ <span class="kv">(' + wdl(row.winsX, row.drawsX, row.lossesX) + ')</span></td>' +
      '<td class="num">' + row.scoreY + '¢ <span class="kv">(' + wdl(row.winsY, row.drawsY, row.lossesY) + ')</span></td>' +
      '<td class="num ' + (row.delta >= 0 ? 'delta-pos' : 'delta-neg') + '">' + (row.delta >= 0 ? '+' : '') + row.delta + '¢</td></tr>').join('');
    const outcomeText = (outcome, profit) => outcome === 'version' ? 'won +' + profit + '¢' : outcome === 'opponent' ? 'opponent won' : 'nobody';
    const changedRows = result.changedOrders.slice(0, 120).map((c) =>
      '<tr><td>' + esc(c.opponentName) + '</td><td class="num">' + esc(c.seed) + '</td><td class="num">' + c.playing + '</td>' +
      '<td class="num">' + (c.orderIndex + 1) + '</td><td class="num">' + c.size + '</td><td class="num">' + c.ceiling + '¢</td>' +
      '<td class="num">' + bidText(c.bidX) + ' → ' + outcomeText(c.outcomeX, c.profitX) + '</td>' +
      '<td class="num">' + bidText(c.bidY) + ' → ' + outcomeText(c.outcomeY, c.profitY) + '</td></tr>').join('');
    viewEl.innerHTML = '<section class="panel">' +
      '<h2 class="screen-title">⇄ Compare versions — ' + esc(result.versionX.name) + ' vs ' + esc(result.versionY.name) + '</h2>' +
      '<p class="screen-sub">Both versions duel the same three opponents on the same seeds (' + seeds.join(', ') +
      '), each duel both seats. Only the version changes — every difference below is caused by the new bidding logic.</p>' +
      '<div class="controls">' +
      '<label>Version X<select id="cmp-x">' + options(versions, cfg.xId) + '</select></label>' +
      '<label>Version Y<select id="cmp-y">' + options(versions, cfg.yId) + '</select></label>' +
      cfg.opponentIds.map((id, i) => '<label>Opponent ' + (i + 1) + '<select id="cmp-opp-' + i + '">' + options(bots, id) + '</select></label>').join('') +
      '<label>First seed<input class="seed-input" id="cmp-seed" type="number" value="' + cfg.baseSeed + '"></label>' +
      '<button class="action" id="cmp-run">⇄ Run comparison</button></div>' +
      '<div class="result-banner">' + esc(result.versionY.name) + ' scores ' + result.totalY + '¢ vs ' + esc(result.versionX.name) + ' ' + result.totalX +
      '¢ — difference <span class="' + (result.delta >= 0 ? 'delta-pos' : 'delta-neg') + '">' + (result.delta >= 0 ? '+' : '') + result.delta + '¢</span> over ' +
      (seeds.length * 3) + ' duels each</div>' +
      '<div class="scroll-box"><table class="log"><thead><tr><th>Opponent</th><th class="num">' + esc(result.versionX.name) + ' total</th>' +
      '<th class="num">' + esc(result.versionY.name) + ' total</th><th class="num">Δ (Y − X)</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<h3 style="margin:16px 0 8px">Orders whose outcome changed (' + result.changedOrders.length + ' of ' + (seeds.length * 3 * 60) + ')</h3>' +
      '<div class="scroll-box" style="max-height:195px"><table class="log"><thead><tr><th>Opponent</th><th class="num">Seed</th><th class="num">Play</th>' +
      '<th class="num">Order</th><th class="num">Size</th><th class="num">Ceiling</th><th class="num">' + esc(result.versionX.name) + ' bid → result</th>' +
      '<th class="num">' + esc(result.versionY.name) + ' bid → result</th></tr></thead><tbody>' + changedRows + '</tbody></table></div>' +
      (result.changedOrders.length > 120 ? '<p class="kv">Showing first 120 changed orders.</p>' : '') +
      '<div class="dev-strip"><span><b>Developer:</b> a bot is <code>bid(visibleState) → integer ¢ | null (pass)</code></span>' +
      '<span>Full duel logs export / import as JSON on the Developer screen</span>' +
      '<button class="ghost" id="cmp-dev">Open Developer →</button></div></section>';
    document.getElementById('cmp-run').addEventListener('click', () => {
      cfg.xId = document.getElementById('cmp-x').value;
      cfg.yId = document.getElementById('cmp-y').value;
      cfg.opponentIds = [0, 1, 2].map((i) => document.getElementById('cmp-opp-' + i).value);
      cfg.baseSeed = Number(document.getElementById('cmp-seed').value) || 42;
      cfg.result = null;
      render();
    });
    document.getElementById('cmp-dev').addEventListener('click', () => { state.view = 'developer'; render(); });
  }

  // ---- Screen 5: Developer (bot interface, log export/import, try your bot) ----
  function renderDeveloper() {
    const cfg = state.developer;
    const arenaLog = state.arena.log || BA.duelEngineRunDuel(botById(state.arena.botAId), botById(state.arena.botBId), state.arena.seed);
    state.arena.log = arenaLog;
    setChip(arenaLog.seed, arenaLog.hash);
    viewEl.innerHTML = '<section class="panel">' +
      '<h2 class="screen-title">&lt;/&gt; Developer — bot interface &amp; duel logs</h2>' +
      '<p class="screen-sub">Write a bot as one JavaScript function. It receives only its visible state — order size, ceiling, own capacity — never the opponent\'s sealed bid.</p>' +
      '<div class="grid-2"><div>' +
      '<pre class="code">// A bot: bid(visibleState) -> integer cents | null (pass)\n' +
      'function myBot(state) {\n' +
      '  // state.order       { size: 1..5, ceiling: 8..28 }\n' +
      '  // state.cost        3 * size (bid must exceed it)\n' +
      '  // state.capacityRemaining   own capacity left (start 24)\n' +
      '  // state.ordersRemaining     incl. current (30..1)\n' +
      '  // state.seat        "A" wins ties, "B" otherwise\n' +
      '  // state.playing     1 or 2 (seats swap in 2)\n' +
      '  // state.score       own profit so far this playing\n' +
      '  // state.random      deterministic [0,1) from the seed\n' +
      '  if (state.order.size > state.capacityRemaining) return null;\n' +
      '  const bid = state.cost + 2;\n' +
      '  return bid <= state.order.ceiling ? bid : null;\n' +
      '}</pre>' +
      '<p class="kv">Valid bid: <b>integer, above cost (3¢ × size), at most the ceiling, capacity enough</b>. ' +
      'Lowest valid bid wins and earns <b>bid − cost</b>; equal bids go to <b>Seat A</b>; no valid bid → nobody. ' +
      'Built-ins live in <code>game/src/builtin-bots.js</code> (Sprint, Marge, Taktik, Zufall-fix) — add yours with ' +
      '<code>botInterfaceDefineBot(id, name, tagline, bidFn)</code> in <code>bot-interface.js</code>.</p>' +
      '<h3>Try your bot</h3>' +
      '<textarea class="bot-code" id="dev-bot-code">function myBot(state) {\n  if (state.order.size > state.capacityRemaining) return null;\n  const scarce = state.capacityRemaining / state.ordersRemaining < 1.2;\n  const bid = state.cost + (scarce ? 4 : 1);\n  return bid <= state.order.ceiling ? bid : null;\n}</textarea>' +
      '<div class="controls" style="margin-top:10px"><label>Opponent<select id="dev-opp">' + options(bots, 'taktik') + '</select></label>' +
      '<label>Seed<input class="seed-input" id="dev-seed" type="text" value="' + esc(state.arena.seed) + '"></label>' +
      '<button class="action" id="dev-try">▶ Duel my bot</button></div>' +
      '<div class="status-line ok" id="dev-try-result">' + esc(cfg.tryResult) + '</div>' +
      '</div><div>' +
      '<h3 style="margin-top:0">Duel log JSON — export / import</h3>' +
      '<p class="kv">Complete log of the current Arena duel (<b>' + esc(arenaLog.botA.name) + ' vs ' + esc(arenaLog.botB.name) +
      '</b>, seed <b>' + esc(arenaLog.seed) + '</b>, hash <b>' + arenaLog.hash + '</b>): seed, bots, 30 orders, both playings, ' +
      'every bid, winner, capacity, score and reason.</p>' +
      '<textarea class="log-json" id="dev-log-json" spellcheck="false">' + esc(BA.logExportDuelJSON(arenaLog)) + '</textarea>' +
      '<div class="controls" style="margin-top:10px">' +
      '<button class="action" id="dev-export">⬇ Export log JSON</button>' +
      '<button class="ghost" id="dev-copy">Copy</button>' +
      '<label>Import file<input type="file" id="dev-import-file" accept=".json,application/json"></label>' +
      '<button class="ghost" id="dev-import">⬆ Import &amp; replay</button></div>' +
      '<div class="status-line ' + (cfg.statusOk ? 'ok' : 'err') + '" id="dev-status">' + esc(cfg.status) + '</div>' +
      '<p class="kv">Import validates the shape (30 orders, 2 playings, seats swapped), verifies the embedded hash, ' +
      're-runs the duel from the seed when both bots are built-in, then opens it in Replay.</p>' +
      '</div></div></section>';
    const status = (text, ok) => {
      cfg.status = text; cfg.statusOk = ok;
      const el = document.getElementById('dev-status');
      el.textContent = text;
      el.className = 'status-line ' + (ok ? 'ok' : 'err');
    };
    document.getElementById('dev-export').addEventListener('click', () => {
      const blob = new Blob([BA.logExportDuelJSON(arenaLog)], { type: 'application/json' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'botarena-duel-seed-' + arenaLog.seed + '-' + arenaLog.hash + '.json';
      link.click();
      URL.revokeObjectURL(link.href);
      status('Exported duel log JSON (seed ' + arenaLog.seed + ', hash ' + arenaLog.hash + ').', true);
    });
    document.getElementById('dev-copy').addEventListener('click', () => {
      document.getElementById('dev-log-json').select();
      status('Log JSON selected — copy it, edit the seed, import it back to see validation.', true);
    });
    const doImport = (text) => {
      const imported = BA.logImportDuelJSON(text);
      if (!imported.ok) { status('Import rejected: ' + imported.errors.join('; '), false); return; }
      const rerun = BA.logImportVerifyByRerun(imported.log);
      state.replay.log = imported.log;
      state.replay.seed = imported.log.seed;
      state.replay.botAId = imported.log.botA.id;
      state.replay.botBId = imported.log.botB.id;
      state.replay.step = 60;
      state.replay.imported = true;
      cfg.status = 'Imported OK — hash ' + imported.log.hash + ' verified' +
        (rerun ? (rerun.reproduced ? ', re-run from seed reproduces it exactly.' : ', but re-run hash differs: ' + rerun.rerunHash) : ' (custom bots: hash only).');
      cfg.statusOk = true;
      state.view = 'replay';
      render();
    };
    document.getElementById('dev-import').addEventListener('click', () => doImport(document.getElementById('dev-log-json').value));
    document.getElementById('dev-import-file').addEventListener('change', (event) => {
      const file = event.target.files[0];
      if (file) file.text().then(doImport);
    });
    document.getElementById('dev-try').addEventListener('click', () => {
      const resultEl = document.getElementById('dev-try-result');
      try {
        const code = document.getElementById('dev-bot-code').value;
        const bidFn = new Function('"use strict"; return (' + code + ');')();
        if (typeof bidFn !== 'function') throw new Error('code must evaluate to a function');
        const myBot = BA.botInterfaceDefineBot('my-bot', 'MyBot', 'Your custom bot', bidFn);
        const opponent = botById(document.getElementById('dev-opp').value);
        const seed = document.getElementById('dev-seed').value.trim() || '2026';
        const log = BA.duelEngineRunDuel(myBot, opponent, seed);
        cfg.tryResult = 'MyBot vs ' + opponent.name + ' (seed ' + seed + '): ' + log.result + ' · hash ' + log.hash;
        resultEl.textContent = cfg.tryResult;
        resultEl.className = 'status-line ok';
        setChip(log.seed, log.hash);
      } catch (err) {
        resultEl.textContent = 'Bot error: ' + err.message;
        resultEl.className = 'status-line err';
      }
    });
  }

  function render() {
    document.querySelectorAll('.tab').forEach((tab) => {
      tab.classList.toggle('active', tab.dataset.view === state.view);
    });
    if (state.view === 'arena') renderArena();
    else if (state.view === 'replay') renderReplay();
    else if (state.view === 'leaderboard') renderLeaderboard();
    else if (state.view === 'compare') renderCompare();
    else renderDeveloper();
  }
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => { stopTimers(); state.view = tab.dataset.view; render(); });
  });
  render();
})();
