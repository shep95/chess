/* Bot Arena: two bots play a match; colours alternate and each opening is played from both sides. */
/* global ChessJS, AurumBots, Board, Pieces, UCI, Flags */
(function () {
  'use strict';

  // Short, ordinary openings so that games between fixed bots are not all identical.
  var OPENINGS = [
    'e2e4 e7e5 g1f3 b8c6', 'd2d4 d7d5 c2c4 e7e6', 'e2e4 c7c5 g1f3 d7d6', 'd2d4 g8f6 c2c4 g7g6',
    'c2c4 e7e5 b1c3 g8f6', 'e2e4 e7e6 d2d4 d7d5', 'g1f3 d7d5 g2g3 g8f6', 'e2e4 c7c6 d2d4 d7d5',
    'd2d4 d7d5 g1f3 g8f6', 'e2e4 d7d6 d2d4 g8f6'
  ];
  function $(id) { return document.getElementById(id); }
  function xy(s) { return [s.charCodeAt(0) - 97, +s[1] - 1]; }
  function botName(id) { return AurumBots.LIST.filter(function (b) { return b.id === id; })[0].name; }

  // The two sides of a match by name; when both are the same bot they get A and B.
  function label(isA) {
    var m = match, id = isA ? m.a : m.b;
    return botName(id) + (m.a === m.b ? (isA ? ' A' : ' B') : '');
  }

  var board = new Board($('board'), {});
  var match = null, worker = null, inline = null, jobId = 0;

  AurumBots.LIST.forEach(function (b, i) {
    ['botA', 'botB'].forEach(function (id) {
      var o = document.createElement('option');
      o.value = b.id; o.textContent = (i + 1) + '. ' + b.name;
      $(id).appendChild(o);
    });
  });
  $('botA').value = 'axrlen';
  $('botB').value = 'sf-max';
  function pickFlags() {
    ['A', 'B'].forEach(function (s) {
      var box = $('flags' + s), name = botName($('bot' + s).value);
      box.textContent = '';
      Flags.prepend(box, name);
    });
  }
  $('botA').addEventListener('change', pickFlags);
  $('botB').addEventListener('change', pickFlags);
  pickFlags();

  // Text for a name, with its flags in front.
  function named(node, text, name) { node.textContent = text; return Flags.prepend(node, name); }
  function isOurs(id) { return id.indexOf('axrlen') === 0; }

  // Before the opponent of sharma aureon elion moves, show how sharma weighs its replies.
  function predictFor(m, id, turnA, then) {
    var bot = turnA ? m.a : m.b, other = turnA ? m.b : m.a;
    if (isOurs(bot) || !isOurs(other)) { then(); return; }
    ask({ id: id, bot: other, predict: true, moves: m.moves.slice(), timeMs: 400 }, function (res) {
      if (match !== m || id !== jobId) return;
      if (res) showPrediction(m, res, label(turnA), botName(bot));
      then(res);
    });
  }
  function san(chess, mv) {
    var c = new ChessJS.Chess(chess.fen());
    return c.move({ from: mv.slice(0, 2), to: mv.slice(2, 4), promotion: mv[4] }).san;
  }
  function showPrediction(m, res, who, name) {
    var box = $('predict');
    box.textContent = '';
    box.appendChild(named(el('p', ''), who + ' is to move', name));
    res.moves.slice(0, 5).forEach(function (e) {
      var row = el('div', '', 'odds');
      row.setAttribute('data-move', e.move);
      row.appendChild(el('span', san(m.chess, e.move)));
      var bar = document.createElement('progress');
      bar.max = 1; bar.value = e.p;
      row.appendChild(bar);
      row.appendChild(el('b', Math.round(e.p * 100) + '%'));
      box.appendChild(row);
    });
    var rest = res.moves.slice(5).reduce(function (t, e) { return t + e.p; }, 0);
    box.appendChild(el('p', 'all other moves: ' + Math.round(rest * 100) + '%'));
    box.appendChild(el('p', 'estimated by sharma aureon elion, depth ' + res.depth));
  }
  function markPlayed(res, move) {
    var rank = res.moves.map(function (e) { return e.move; }).indexOf(move), box = $('predict');
    var row = box.querySelector('[data-move="' + move + '"]');
    if (row) row.classList.add('hit');
    var m = match;
    m.called++;
    if (rank === 0) m.top1++;
    if (rank >= 0 && rank < 3) m.top3++;
    box.appendChild(el('p', 'played: its #' + (rank + 1) + ' pick. this match: first pick right ' + m.top1 + '/' + m.called + ', in top three ' + m.top3 + '/' + m.called));
  }

  function draw(chess, last) {
    board.render({
      pieceAt: function (x, y) {
        var p = chess.get('abcdefgh'[x] + (y + 1));
        return p ? { t: p.type, o: p.color === 'w' ? 0 : 1, dead: false } : null;
      },
      lastMove: last ? { from: xy(last.slice(0, 2)), to: xy(last.slice(2, 4)) } : null,
      animate: last ? { from: xy(last.slice(0, 2)), to: xy(last.slice(2, 4)) } : null,
      pieceUrl: function (t, o) { return Pieces.url(t, o ? '#2b211a' : '#f3e6c8', 'gilded'); },
      pieceAngle: function () { return 0; },
      animMs: 180,
      movable: function () { return false; }
    });
  }

  // Stockfish runs in its own worker and speaks UCI.
  var sfWorker = null, sf = null, sfTimer = 0;
  function stopStockfish() {
    clearTimeout(sfTimer);
    if (sfWorker) sfWorker.terminate();
    sfWorker = sf = null;
  }
  function askStockfish(job, done) {
    function fail() { stopStockfish(); done(null); }
    try {
      if (!sfWorker) {
        sfWorker = new Worker('js/vendor/stockfish/stockfish-19-lite-single.js');
        sfWorker.onmessage = function (e) { sf.line(e.data); };
        sf = UCI.create(function (line) { sfWorker.postMessage(line); });
      }
    } catch (e) { fail(); return; } // needs to be served over http, not opened as a file
    sfWorker.onerror = fail;
    sfTimer = setTimeout(fail, job.clock ? Math.max(job.clock.w, job.clock.b) + 20000 : job.timeMs + 20000);
    sf.think(job, function (res) { clearTimeout(sfTimer); done(res); });
  }

  function ask(job, done) {
    if (!job.predict && job.bot.indexOf('sf-') === 0) { askStockfish(job, done); return; }
    function local() {
      inline = inline || AurumBots.create();
      setTimeout(function () { done(job.predict ? inline.predict(job) : inline.think(job)); }, 30);
    }
    try { worker = worker || new Worker('js/axrlen-worker.js'); } catch (e) { local(); return; }
    worker.onmessage = function (e) { if (e.data.id === job.id) done(e.data.result); };
    worker.onerror = function () { worker = null; local(); };
    worker.postMessage(job);
  }

  function el(tag, text, cls) {
    var n = document.createElement(tag);
    n.textContent = text;
    if (cls) n.className = cls;
    return n;
  }
  function showReading(res, who) {
    var r = res.reading, box = $('reading');
    box.textContent = '';
    box.appendChild(named(el('p', ''), 'by ' + who, who));
    box.appendChild(el('p', r.stage + ' · ' + r.archetype + ': ' + r.trait));
    if (res.opponent) box.appendChild(el('p', 'opponent read as ' + res.opponent.archetype + ' (' + res.opponent.stage + ', from ' + res.opponent.moves + ' of its moves)'));
    box.appendChild(el('p', 'verdict: ' + r.verdict + ' (depth ' + res.depth + ', ' + res.nodes.toLocaleString() + ' positions)'));
    box.appendChild(el('p', 'white case: pressure ' + r.white.pressure + ', mobility ' + r.white.mobility));
    box.appendChild(el('p', 'black case: pressure ' + r.black.pressure + ', mobility ' + r.black.mobility));
    (res.paths || []).forEach(function (p) {
      box.appendChild(el('div', p.color + ': ' + p.line.join(' → '), 'path ' + p.color.split(' ')[0]));
    });
  }

  function scoreText() {
    var m = match;
    var score = $('score');
    score.textContent = '';
    score.appendChild(named(el('span', ''), label(true) + ' ' + m.points[0], label(true)));
    score.appendChild(el('span', ' – '));
    score.appendChild(named(el('span', ''), m.points[1] + ' ' + label(false), label(false)));
    $('record').textContent = m.wins + ' wins, ' + m.draws + ' draws, ' + m.losses + ' losses for ' + label(true) +
      ' after ' + m.played + ' of ' + m.total + ' games';
  }

  function mmss(ms) {
    var s = Math.max(0, ms) / 1000;
    return s < 20 ? s.toFixed(1) + 's' : Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2);
  }
  function nameRows(spent) {
    var m = match;
    [['whiteName', '○ White: ', m.aWhite, 0], ['blackName', '● Black: ', !m.aWhite, 1]].forEach(function (r) {
      var node = named($(r[0]), r[1] + label(r[2]), label(r[2]));
      if (m.clock) node.appendChild(el('span', mmss(m.left[r[3]]), 'clock'));
      if (spent && spent.side === r[3]) node.appendChild(el('span', 'took ' + (spent.ms / 1000).toFixed(1) + 's', 'took'));
    });
  }

  function newGame() {
    var m = match, n = m.played;
    m.chess = new ChessJS.Chess();
    m.moves = [];
    m.aWhite = n % 2 === 0;
    OPENINGS[Math.floor(n / 2) % OPENINGS.length].split(' ').forEach(function (mv) {
      m.chess.move({ from: mv.slice(0, 2), to: mv.slice(2, 4) });
      m.moves.push(mv);
    });
    m.left = m.clock ? [m.clock.base, m.clock.base] : null;
    nameRows();
    $('moves').textContent = m.chess.history().join(' ');
    board.setup(8, 0, function () { return true; });
    draw(m.chess, null);
    step();
  }

  function verdictOf(c) {
    if (c.isCheckmate()) return { winner: c.turn() === 'w' ? 'b' : 'w', why: 'checkmate' };
    if (c.isStalemate()) return { why: 'stalemate' };
    if (c.isThreefoldRepetition()) return { why: 'repetition' };
    if (c.isInsufficientMaterial()) return { why: 'insufficient material' };
    if (c.isDrawByFiftyMoves()) return { why: '50-move rule' };
    if (c.history().length >= 300) return { why: '150-move limit' };
    return null;
  }

  function step() {
    var m = match;
    if (!m || m.paused || m.thinking) return;
    var turnA = (m.chess.turn() === 'w') === m.aWhite, bot = turnA ? m.a : m.b, id = ++jobId;
    m.thinking = true;
    $('whiteName').classList.toggle('turn', m.chess.turn() === 'w');
    $('blackName').classList.toggle('turn', m.chess.turn() === 'b');
    $('status').textContent = 'Game ' + (m.played + 1) + ': ' + label(turnA) + ' is thinking…';
    predictFor(m, id, turnA, function (prediction) {
      var side = m.chess.turn() === 'w' ? 0 : 1, job = { id: id, bot: bot, moves: m.moves.slice(), timeMs: m.time, paths: bot.indexOf('axrlen') === 0 };
      if (m.clock) {
        delete job.timeMs;
        job.clockMs = m.left[side]; job.incMs = m.clock.inc;
        job.clock = { w: Math.round(m.left[0]), b: Math.round(m.left[1]), inc: m.clock.inc };
      }
      var asked = Date.now();
      ask(job, function (res) {
        if (match !== m || id !== jobId) return;
        m.thinking = false;
        if (!res) { $('status').textContent = 'Match stopped: ' + label(turnA) + ' failed to move.'; end(); return; }
        m.chess.move({ from: res.move.slice(0, 2), to: res.move.slice(2, 4), promotion: res.move[4] });
        var ms = Date.now() - asked;
        if (m.clock) {
          m.left[side] -= ms;
          if (m.left[side] < 0) { nameRows({ side: side, ms: ms }); finish({ winner: side === 0 ? 'b' : 'w', why: 'time' }); return; }
          m.left[side] += m.clock.inc;
        }
        nameRows({ side: side, ms: ms });
        if (prediction) markPlayed(prediction, res.move);
        m.moves.push(res.move);
        draw(m.chess, res.move);
        $('moves').textContent = m.chess.history().join(' ');
        $('moves').scrollTop = 1e6;
        if (res.reading) showReading(res, label(turnA));
        var v = verdictOf(m.chess);
        if (v) finish(v);
        else setTimeout(step, 250);
      });
    });
  }

  function finish(v) {
    var m = match, aPoints = !v.winner ? 0.5 : ((v.winner === 'w') === m.aWhite ? 1 : 0);
    m.points[0] += aPoints; m.points[1] += 1 - aPoints;
    if (aPoints === 1) m.wins++; else if (aPoints === 0) m.losses++; else m.draws++;
    m.played++;
    scoreText();
    var text = 'Game ' + m.played + ': ' + (v.winner ? label((v.winner === 'w') === m.aWhite) + ' (' + (v.winner === 'w' ? 'white' : 'black') + ') wins by ' : 'draw by ') + v.why + '.';
    $('status').textContent = text;
    if (m.played >= m.total) { $('status').textContent = text + ' Match over.'; end(); return; }
    setTimeout(function () { if (match === m) { m.pending = true; if (!m.paused) { m.pending = false; newGame(); } } }, 1800);
  }

  function end() {
    jobId++;
    if (worker) { worker.terminate(); worker = null; }
    stopStockfish();
    match = null;
    $('start').disabled = false; $('pause').disabled = true; $('stop').disabled = true;
    $('pause').textContent = 'Pause';
  }

  function clockOf(v) {
    var c = /^clock:(\d+)\+(\d+)$/.exec(v);
    return c ? { base: c[1] * 1000, inc: c[2] * 1000 } : null;
  }
  $('start').addEventListener('click', function () {
    match = { a: $('botA').value, b: $('botB').value, time: +$('time').value || 0, clock: clockOf($('time').value), total: +$('games').value, played: 0, points: [0, 0], wins: 0, draws: 0, losses: 0, called: 0, top1: 0, top3: 0, paused: false };
    $('start').disabled = true; $('pause').disabled = false; $('stop').disabled = false;
    scoreText();
    newGame();
  });
  $('pause').addEventListener('click', function () {
    if (!match) return;
    match.paused = !match.paused;
    $('pause').textContent = match.paused ? 'Resume' : 'Pause';
    if (match.paused) return;
    if (match.pending) { match.pending = false; newGame(); } else step();
  });
  $('stop').addEventListener('click', function () { $('status').textContent = 'Match stopped.'; end(); });

  board.setup(8, 0, function () { return true; });
  draw(new ChessJS.Chess(), null);
})();
