/*
 * Aurum Chess — classic 1v1 adapter around chess.js (BSD-2-Clause),
 * plus a small alpha-beta engine for the offline computer opponent.
 * Coordinates: x = file 0..7 (a..h), y = rank 0..7 (1..8).
 * Seats: 0 = White, 1 = Black.
 */
(function (root) {
  'use strict';

  var ChessJS = root.ChessJS || (typeof require !== 'undefined' ? require('./vendor/chess.js') : null);
  var FILES = 'abcdefgh';
  var START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';

  // Odds games: material removed from White (the stronger player gives odds).
  var ODDS = {
    none: START,
    pawn: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPP1PP/RNBQKBNR w KQkq - 0 1',   // f-pawn
    knight: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1', // b1 knight
    rook: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1',    // a1 rook
    queen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1'
  };

  function sq(x, y) { return FILES[x] + (y + 1); }
  function xy(s) { return [s.charCodeAt(0) - 97, parseInt(s.slice(1), 10) - 1]; }

  // Rule variants on the 8x8 board.
  var VARIANTS = {
    standard: 'Standard', chess960: 'Chess960', threecheck: 'Three-Check',
    koth: 'King of the Hill', dice: 'Dice Chess', armageddon: 'Armageddon'
  };
  var DIE_FACES = ['p', 'n', 'b', 'r', 'q', 'k']; // 1..6
  var HILL = { d4: 1, e4: 1, d5: 1, e5: 1 };

  // A random Chess960 start: bishops on opposite colours, king between the rooks.
  function random960(rand) {
    rand = rand || Math.random;
    var r = new Array(8), free = function () { var f = []; for (var i = 0; i < 8; i++) if (!r[i]) f.push(i); return f; };
    r[Math.floor(rand() * 4) * 2] = 'b';
    r[Math.floor(rand() * 4) * 2 + 1] = 'b';
    var f = free(); r[f[Math.floor(rand() * f.length)]] = 'q';
    f = free(); r[f[Math.floor(rand() * f.length)]] = 'n';
    f = free(); r[f[Math.floor(rand() * f.length)]] = 'n';
    f = free(); r[f[0]] = 'r'; r[f[1]] = 'k'; r[f[2]] = 'r';
    var back = r.join('');
    return back + '/pppppppp/8/8/8/8/PPPPPPPP/' + back.toUpperCase() + ' w - - 0 1';
  }
  // Castling rights for a 960 start: the rook files either side of the king.
  function rights960(fen) {
    var rows = fen.split(' ')[0].split('/');
    function side(row, k, r) {
      var cells = [], i, j;
      for (i = 0; i < row.length; i++) { var ch = row[i]; if (/\d/.test(ch)) for (j = 0; j < +ch; j++) cells.push(''); else cells.push(ch); }
      var kf = cells.indexOf(k), out = { k: null, q: null };
      if (kf < 0) return out;
      for (i = 7; i > kf; i--) if (cells[i] === r) { out.k = i; break; }
      for (i = 0; i < kf; i++) if (cells[i] === r) { out.q = i; break; }
      return out;
    }
    return { w: side(rows[7], 'K', 'R'), b: side(rows[0], 'k', 'r') };
  }
  function boardFromFen(fen) {
    var rows = fen.split(' ')[0].split('/'), b = [];
    for (var y = 7; y >= 0; y--) {
      var row = rows[7 - y], x = 0;
      b[y] = [];
      for (var i = 0; i < row.length; i++) {
        var ch = row[i];
        if (/\d/.test(ch)) for (var j = 0; j < +ch; j++) b[y][x++] = '';
        else b[y][x++] = ch;
      }
    }
    return b;
  }
  function fenFromBoard(b, rest) {
    var rows = [];
    for (var y = 7; y >= 0; y--) {
      var s = '', e = 0;
      for (var x = 0; x < 8; x++) { if (!b[y][x]) e++; else { if (e) { s += e; e = 0; } s += b[y][x]; } }
      if (e) s += e;
      rows.push(s);
    }
    return rows.join('/') + ' ' + rest;
  }

  function ClassicGame(opts) {
    opts = opts || {};
    this.size = 8;
    this.seatCount = 2;
    this.variant = Object.prototype.hasOwnProperty.call(VARIANTS, opts.variant || '') ? opts.variant : 'standard';
    this.odds = opts.odds && Object.prototype.hasOwnProperty.call(ODDS, opts.odds) && this.variant !== 'chess960' ? opts.odds : 'none';
    this.startFen = opts.startFen || (this.variant === 'chess960' ? random960() : ODDS[this.odds]);
    this.chess = new ChessJS.Chess(this.startFen);
    this.die = null;    // Dice Chess: the piece type rolled for this turn
    if (this.variant === 'chess960') { this.rights = rights960(this.startFen); this.rightsStack = [JSON.stringify(this.rights)]; }
    this.forced = null; // result set by resign / timeout / agreement
    this.history = [];  // {seat, san, captured, check}
    this.fens = [this.chess.fen()];
  }
  ClassicGame.ODDS = Object.keys(ODDS);
  ClassicGame.VARIANTS = VARIANTS;
  ClassicGame.DIE_FACES = DIE_FACES;
  ClassicGame.HILL = HILL;
  ClassicGame.random960 = random960;
  ClassicGame.SEAT_NAMES = ['White', 'Black'];
  ClassicGame.sq = sq;

  var P = ClassicGame.prototype;

  P.isValid = function (x, y) { return x >= 0 && y >= 0 && x < 8 && y < 8; };
  P.pieceAt = function (x, y) {
    var p = this.chess.get(sq(x, y));
    return p ? { t: p.type, o: p.color === 'w' ? 0 : 1, dead: false } : null;
  };
  P.turn = function () { return this.chess.turn() === 'w' ? 0 : 1; };
  P.isEnemy = function (a, b) { return a !== b; };

  P.legalMovesFrom = function (x, y) {
    if (this.isOver()) return [];
    var p = this.chess.get(sq(x, y));
    if (!p) return [];
    if (this.variant === 'dice' && this.die && p.type !== this.die) return [];
    var seen = {};
    var out = this.chess.moves({ square: sq(x, y), verbose: true }).filter(function (m) {
      if (seen[m.to]) return false;
      seen[m.to] = true; return true;
    }).map(function (m) {
      return { to: xy(m.to), promo: !!m.promotion, capture: !!m.captured, castle: /[kq]/.test(m.flags) };
    });
    if (this.variant === 'chess960' && p.type === 'k') {
      var self = this;
      this._castles960().forEach(function (c) {
        if (!seen[sq(c.rook, c.rank)]) { out.push({ to: [c.rook, c.rank], castle: true }); seen[sq(c.rook, c.rank)] = true; }
        if (!seen[sq(c.kingTo, c.rank)] && c.kingTo !== c.kingFrom) { out.push({ to: [c.kingTo, c.rank], castle: true }); seen[sq(c.kingTo, c.rank)] = true; }
      });
      void self;
    }
    return out;
  };

  /* ---------- Chess960 castling ---------- */
  P._castles960 = function () {
    var color = this.chess.turn(), r = this.rights && this.rights[color], out = [];
    if (!r || this.chess.inCheck()) return out;
    var rank = color === 'w' ? 0 : 7, them = color === 'w' ? 'b' : 'w';
    var b = boardFromFen(this.chess.fen()), kf = -1, x;
    for (x = 0; x < 8; x++) if (b[rank][x] === (color === 'w' ? 'K' : 'k')) kf = x;
    if (kf < 0) return out;
    var self = this;
    ['k', 'q'].forEach(function (side) {
      var rf = r[side];
      if (rf === null || rf === undefined) return;
      if (b[rank][rf] !== (color === 'w' ? 'R' : 'r')) return;
      var kTo = side === 'k' ? 6 : 2, rTo = side === 'k' ? 5 : 3;
      var lo = Math.min(kf, kTo, rf, rTo), hi = Math.max(kf, kTo, rf, rTo);
      for (var i = lo; i <= hi; i++) if (i !== kf && i !== rf && b[rank][i]) return;
      // squares the king crosses must not be attacked (king and rook lifted off)
      var t = b.map(function (row) { return row.slice(); });
      t[rank][kf] = ''; t[rank][rf] = '';
      var probe = new ChessJS.Chess();
      probe.load(fenFromBoard(t, color + ' - - 0 1'), { skipValidation: true });
      var step = kTo >= kf ? 1 : -1;
      for (var s = kf; ; s += step) {
        if (probe.isAttacked(sq(s, rank), them)) return;
        if (s === kTo) break;
      }
      out.push({ side: side, rank: rank, kingFrom: kf, kingTo: kTo, rook: rf, rookTo: rTo });
    });
    void self;
    return out;
  };
  P._doCastle960 = function (c) {
    var color = this.chess.turn(), seat = this.turn();
    var parts = this.chess.fen().split(' ');
    var b = boardFromFen(parts[0]);
    var K = color === 'w' ? 'K' : 'k', R = color === 'w' ? 'R' : 'r';
    b[c.rank][c.kingFrom] = ''; b[c.rank][c.rook] = '';
    b[c.rank][c.kingTo] = K; b[c.rank][c.rookTo] = R;
    var next = color === 'w' ? 'b' : 'w';
    var full = +parts[5] + (color === 'b' ? 1 : 0);
    this.chess.load(fenFromBoard(b, next + ' - - ' + (+parts[4] + 1) + ' ' + full));
    this.rights[color] = { k: null, q: null };
    var san = c.side === 'k' ? 'O-O' : 'O-O-O';
    if (this.chess.isCheckmate()) san += '#'; else if (this.chess.inCheck()) san += '+';
    return { seat: seat, san: san, captured: null, check: /[+#]/.test(san), events: [], from: [c.kingFrom, c.rank], to: [c.rook, c.rank], piece: 'k', castle: c.side };
  };
  P._updateRights960 = function (m) {
    var color = m.color, them = color === 'w' ? 'b' : 'w', R = this.rights;
    var f = xy(m.from), t = xy(m.to), rank = color === 'w' ? 0 : 7, erank = color === 'w' ? 7 : 0;
    if (m.piece === 'k') R[color] = { k: null, q: null };
    if (m.piece === 'r' && f[1] === rank) { if (R[color].k === f[0]) R[color].k = null; if (R[color].q === f[0]) R[color].q = null; }
    if (m.captured === 'r' && t[1] === erank) { if (R[them].k === t[0]) R[them].k = null; if (R[them].q === t[0]) R[them].q = null; }
  };

  /* ---------- Dice Chess ---------- */
  // Roll until a face names a piece type that can move. Returns the faces shown.
  P.rollDie = function (rand) {
    rand = rand || Math.random;
    var avail = {};
    this.chess.moves({ verbose: true }).forEach(function (m) { avail[m.piece] = 1; });
    var seq = [];
    if (!Object.keys(avail).length) { this.die = null; return seq; }
    for (var i = 0; i < 40; i++) {
      var t = DIE_FACES[Math.floor(rand() * 6)];
      seq.push(t);
      if (avail[t]) break;
    }
    if (!avail[seq[seq.length - 1]]) seq.push(Object.keys(avail)[0]);
    this.die = seq[seq.length - 1];
    return seq;
  };

  /* ---------- Three-Check ---------- */
  P.checksBy = function (seat) {
    return this.history.filter(function (h) { return !h.meta && h.seat === seat && h.check; }).length;
  };

  P.move = function (from, to, promo) {
    if (this.isOver()) return null;
    var seat = this.turn();
    var src = this.chess.get(sq(from[0], from[1]));
    if (!src) return null;
    if (this.variant === 'dice' && this.die && src.type !== this.die) return null;
    var rec;
    if (this.variant === 'chess960' && src.type === 'k') {
      var plain = this.chess.moves({ square: sq(from[0], from[1]), verbose: true }).some(function (mv) { return mv.to === sq(to[0], to[1]); });
      var c = this._castles960().filter(function (c) {
        return (to[0] === c.rook && to[1] === c.rank) || (!plain && to[0] === c.kingTo && to[1] === c.rank);
      })[0];
      if (c) rec = this._doCastle960(c);
    }
    if (!rec) {
      var m;
      try {
        m = this.chess.move({ from: sq(from[0], from[1]), to: sq(to[0], to[1]), promotion: promo || 'q' });
      } catch (e) { return null; }
      if (!m) return null;
      if (this.variant === 'chess960') this._updateRights960(m);
      rec = {
        seat: seat, san: m.san, piece: m.piece, promo: m.promotion || null,
        captured: m.captured ? { t: m.captured, o: 1 - seat, dead: false } : null,
        check: /[+#]/.test(m.san), events: [], from: xy(m.from), to: xy(m.to)
      };
    }
    if (this.variant === 'dice') { rec.die = this.die; this.die = null; }
    if (this.chess.isCheckmate()) rec.events.push({ type: 'mate', seat: 1 - seat });
    this.history.push(rec);
    this.fens.push(this.chess.fen());
    if (this.rightsStack) this.rightsStack.push(JSON.stringify(this.rights));
    return rec;
  };

  P.lastMove = function () {
    var h = this.history[this.history.length - 1];
    return h && h.from ? { from: h.from, to: h.to } : null;
  };

  P.kingInCheck = function () {
    if (!this.chess.inCheck()) return [];
    var color = this.chess.turn();
    var sqs = this.chess.findPiece({ type: 'k', color: color });
    return sqs.map(xy);
  };

  P.isOver = function () { return !!this.result(); };

  P._repetition = function () {
    var key = function (f) { return f.split(' ').slice(0, 4).join(' '); };
    var now = key(this.fens[this.fens.length - 1]), n = 0;
    for (var i = 0; i < this.fens.length; i++) if (key(this.fens[i]) === now) n++;
    return n >= 3;
  };
  P._baseResult = function () {
    if (this.forced) return this.forced;
    var c = this.chess, v = this.variant;
    if (v === 'threecheck') {
      for (var s = 0; s < 2; s++) if (this.checksBy(s) >= 3) return { winners: [s], reason: 'three checks' };
    }
    if (v === 'koth') {
      var w = c.findPiece({ type: 'k', color: 'w' })[0], b = c.findPiece({ type: 'k', color: 'b' })[0];
      if (w && HILL[w]) return { winners: [0], reason: 'king of the hill' };
      if (b && HILL[b]) return { winners: [1], reason: 'king of the hill' };
    }
    if (c.isCheckmate()) return { winners: [this.turn() === 0 ? 1 : 0], reason: 'checkmate' };
    if (c.isStalemate()) return { winners: [], draw: true, reason: 'stalemate' };
    if (v === 'chess960' ? this._repetition() : c.isThreefoldRepetition()) return { winners: [], draw: true, reason: 'threefold repetition' };
    if (c.isInsufficientMaterial() && v !== 'koth') return { winners: [], draw: true, reason: 'insufficient material' };
    if (c.isDrawByFiftyMoves()) return { winners: [], draw: true, reason: '50-move rule' };
    return null;
  };
  P.result = function () {
    var r = this._baseResult();
    if (r && r.draw && this.variant === 'armageddon') return { winners: [1], reason: 'Armageddon: ' + r.reason + ' counts for Black' };
    return r;
  };

  // Does `seat` have mating material at all? (used for timeouts)
  P._hasMatingMaterial = function (seat) {
    var color = seat === 0 ? 'w' : 'b';
    var minors = 0, other = false;
    this.chess.board().forEach(function (row) {
      row.forEach(function (p) {
        if (!p || p.color !== color || p.type === 'k') return;
        if (p.type === 'n' || p.type === 'b') minors++; else other = true;
      });
    });
    return other || minors >= 2;
  };

  P.forfeit = function (seat, reason) {
    if (this.isOver()) return null;
    var other = 1 - seat;
    if (reason === 'timeout' && !this._hasMatingMaterial(other)) {
      this.forced = { winners: [], draw: true, reason: 'timeout vs insufficient material' };
    } else {
      this.forced = { winners: [other], reason: reason };
    }
    var rec = { seat: seat, san: reason === 'timeout' ? '(time)' : '(resigns)', events: [], meta: true };
    this.history.push(rec);
    this.fens.push(this.chess.fen());
    if (this.rightsStack) this.rightsStack.push(JSON.stringify(this.rights));
    return rec;
  };

  P.agreeDraw = function () {
    if (this.isOver()) return;
    this.forced = { winners: [], draw: true, reason: 'agreement' };
    this.history.push({ seat: this.turn(), san: '(draw agreed)', events: [], meta: true });
    this.fens.push(this.chess.fen());
    if (this.rightsStack) this.rightsStack.push(JSON.stringify(this.rights));
  };

  P.undo = function () {
    if (!this.history.length) return false;
    var last = this.history.pop();
    this.fens.pop();
    if (last.meta) { this.forced = null; if (this.rightsStack) this.rightsStack.pop(); return true; }
    this.die = null;
    if (this.variant === 'chess960') {
      this.rightsStack.pop();
      this.rights = JSON.parse(this.rightsStack[this.rightsStack.length - 1]);
      this.chess.load(this.fens[this.fens.length - 1]);
      return true;
    }
    this.chess.undo();
    return true;
  };
  P.canUndo = function () { return this.history.length > 0; };
  P.plyCount = function () { return this.history.length; };

  // Lightweight board view of a past position for review mode.
  P.viewAt = function (ply) {
    var fen = this.fens[Math.min(ply, this.fens.length - 1)];
    var c = new ChessJS.Chess(fen);
    var h = ply > 0 ? this.history[ply - 1] : null;
    return {
      pieceAt: function (x, y) {
        var p = c.get(sq(x, y));
        return p ? { t: p.type, o: p.color === 'w' ? 0 : 1, dead: false } : null;
      },
      lastMove: h && h.from ? { from: h.from, to: h.to } : null,
      checks: c.inCheck() ? c.findPiece({ type: 'k', color: c.turn() }).map(xy) : []
    };
  };

  P.pgn = function (headers) {
    if (this.variant !== 'standard') headers = Object.assign({ Variant: VARIANTS[this.variant] }, headers || {});
    if (this.variant === 'chess960') return this._manualPgn(headers);
    var c = new ChessJS.Chess(this.startFen);
    if (this.startFen !== START) { c.setHeader('SetUp', '1'); c.setHeader('FEN', this.startFen); }
    for (var k in headers || {}) c.setHeader(k, headers[k]);
    this.history.forEach(function (h) { if (!h.meta) c.move(h.san); });
    var r = this.result();
    c.setHeader('Result', !r ? '*' : r.draw ? '1/2-1/2' : r.winners[0] === 0 ? '1-0' : '0-1');
    return c.pgn();
  };

  P._manualPgn = function (headers) {
    var r = this.result();
    var res = !r ? '*' : r.draw ? '1/2-1/2' : r.winners[0] === 0 ? '1-0' : '0-1';
    var hs = Object.assign({ SetUp: '1', FEN: this.startFen }, headers || {}, { Result: res });
    var out = Object.keys(hs).map(function (k) { return '[' + k + ' "' + String(hs[k]).replace(/["\\]/g, '') + '"]'; }).join('\n') + '\n\n';
    var moves = this.history.filter(function (h) { return !h.meta; }), s = [];
    moves.forEach(function (h, i) { if (i % 2 === 0) s.push((i / 2 + 1) + '.'); s.push(h.san); });
    return out + s.join(' ') + ' ' + res;
  };

  P.fen = function () { return this.chess.fen(); };

  P.serialize = function () {
    return { kind: 'classic', variant: this.variant, startFen: this.startFen, odds: this.odds, history: this.history, forced: this.forced, die: this.die };
  };

  ClassicGame.deserialize = function (d) {
    var g = new ClassicGame({ startFen: d.startFen, odds: d.odds, variant: d.variant });
    (d.history || []).forEach(function (h) {
      if (h.meta) { g.history.push(h); g.fens.push(g.chess.fen()); if (g.rightsStack) g.rightsStack.push(JSON.stringify(g.rights)); return; }
      if (g.variant !== 'standard') {
        if (g.variant === 'dice') g.die = h.die || null;
        var rec = g.move(h.from, h.to, h.promo);
        if (!rec) throw new Error('bad saved move ' + h.san);
        return;
      }
      var m = g.chess.move(h.san);
      g.history.push(h);
      g.fens.push(g.chess.fen());
      if (!m) throw new Error('bad saved move ' + h.san);
    });
    g.forced = d.forced || null;
    if (g.variant === 'dice') g.die = d.die && DIE_FACES.indexOf(d.die) >= 0 ? d.die : null;
    return g;
  };

  // Load a PGN typed or pasted by the user.
  ClassicGame.fromPgn = function (text) {
    var c = new ChessJS.Chess();
    c.loadPgn(text);
    var headers = c.getHeaders ? c.getHeaders() : {};
    var g = new ClassicGame({ startFen: headers.FEN || START });
    c.history({ verbose: true }).forEach(function (m) { g.move(xy(m.from), xy(m.to), m.promotion); });
    return { game: g, headers: headers };
  };

  /* ---------------- coaching ---------------- */
  var COACH_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  // Position as if the opponent of `seat` were to move.
  P._opponentView = function (seat) {
    var parts = this.chess.fen().split(' ');
    parts[1] = seat === 0 ? 'b' : 'w';
    parts[3] = '-';
    var c = new ChessJS.Chess();
    c.load(parts.join(' '), { skipValidation: true });
    return c;
  };
  // Captures the opponent could make against `seat`'s pieces, with material gain.
  P.threatsAgainst = function (seat) {
    var c = this._opponentView(seat), us = seat === 0 ? 'w' : 'b', res = [];
    var moves;
    try { moves = c.moves({ verbose: true }); } catch (e) { return res; }
    moves.forEach(function (m) {
      if (!m.captured || m.captured === 'k') return;
      c.move(m);
      var defended = c.isAttacked(m.to, us);
      c.undo();
      var gain = defended ? COACH_VAL[m.captured] - COACH_VAL[m.piece] : COACH_VAL[m.captured];
      if (gain > 0) res.push({ from: xy(m.from), to: xy(m.to), attacker: m.piece, victim: m.captured, gain: gain });
    });
    return res.sort(function (a, b) { return b.gain - a.gain || COACH_VAL[a.attacker] - COACH_VAL[b.attacker]; });
  };
  // A move by the opponent of `seat` that would checkmate immediately.
  P.mateThreat = function (seat) {
    var c = this._opponentView(seat), found = null;
    var moves;
    try { moves = c.moves({ verbose: true }); } catch (e) { return null; }
    for (var i = 0; i < moves.length && !found; i++) {
      c.move(moves[i]);
      if (c.isCheckmate()) found = { from: xy(moves[i].from), to: xy(moves[i].to), san: moves[i].san };
      c.undo();
    }
    return found;
  };

  /* ------------------------------------------------------------------ */
  /*  Engine: negamax + alpha-beta + quiescence on chess.js internals    */
  /* ------------------------------------------------------------------ */

  var VAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };
  // Piece-square tables (White's view, a8..h1 row-major), after
  // Tomasz Michniewski's "Simplified Evaluation Function".
  var PST = {
    p: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    n: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    b: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    r: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    q: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    k: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
    ke: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50]
  };

  function evaluate(c) {
    // score from side-to-move's perspective
    var board = c._board, score = 0, nonPawn = 0, i, p;
    for (i = 0; i < 120; i++) {
      if (i & 0x88) { i += 7; continue; }
      p = board[i];
      if (p && p.type !== 'k' && p.type !== 'p') nonPawn += VAL[p.type];
    }
    var endgame = nonPawn <= 2600;
    for (i = 0; i < 120; i++) {
      if (i & 0x88) { i += 7; continue; }
      p = board[i];
      if (!p) continue;
      var r = i >> 4, f = i & 7;
      var idx = p.color === 'w' ? r * 8 + f : (7 - r) * 8 + f;
      var table = p.type === 'k' && endgame ? PST.ke : PST[p.type];
      var v = VAL[p.type] + table[idx];
      score += p.color === 'w' ? v : -v;
    }
    return c._turn === 'w' ? score : -score;
  }

  var MATE = 100000;

  function orderMoves(moves) {
    return moves.sort(function (a, b) {
      var sa = (a.captured ? 10 * VAL[a.captured] - VAL[a.piece] / 10 : 0) + (a.promotion ? 800 : 0);
      var sb = (b.captured ? 10 * VAL[b.captured] - VAL[b.piece] / 10 : 0) + (b.promotion ? 800 : 0);
      return sb - sa;
    });
  }

  function Search(c, deadline) {
    this.c = c; this.deadline = deadline; this.nodes = 0;
  }
  Search.prototype.timeUp = function () {
    if ((++this.nodes & 1023) === 0 && Date.now() > this.deadline) throw new Error('timeout');
  };
  Search.prototype.quiesce = function (alpha, beta, depth) {
    this.timeUp();
    var stand = evaluate(this.c);
    if (stand >= beta) return beta;
    if (stand > alpha) alpha = stand;
    if (depth <= 0) return alpha;
    var moves = orderMoves(this.c._moves({ legal: true }).filter(function (m) { return m.captured || m.promotion; }));
    for (var i = 0; i < moves.length; i++) {
      this.c._makeMove(moves[i]);
      var s = -this.quiesce(-beta, -alpha, depth - 1);
      this.c._undoMove();
      if (s >= beta) return beta;
      if (s > alpha) alpha = s;
    }
    return alpha;
  };
  Search.prototype.negamax = function (depth, alpha, beta, ply) {
    this.timeUp();
    var moves = this.c._moves({ legal: true });
    if (!moves.length) return this.c.inCheck() ? -MATE + ply : 0;
    if (ply > 0 && (this.c.isThreefoldRepetition() || this.c._halfMoves >= 100)) return 0;
    if (depth <= 0) return this.quiesce(alpha, beta, 4);
    orderMoves(moves);
    var best = -Infinity;
    for (var i = 0; i < moves.length; i++) {
      this.c._makeMove(moves[i]);
      var s = -this.negamax(depth - 1, -beta, -alpha, ply + 1);
      this.c._undoMove();
      if (s > best) best = s;
      if (s > alpha) alpha = s;
      if (alpha >= beta) break;
    }
    return best;
  };

  // level: 1 (beginner) .. 4 (strong-ish). Returns {from, to, promo}.
  ClassicGame.prototype.bestMove = function (level, timeMs) {
    level = level || 2;
    var c, v = this.variant, self = this;
    if (v === 'standard' || v === 'armageddon') {
      c = new ChessJS.Chess(this.startFen);
      this.history.forEach(function (h) { if (!h.meta) c.move(h.san); });
    } else c = new ChessJS.Chess(this.chess.fen());
    var rootMoves = c._moves({ legal: true });
    if (v === 'dice' && this.die) rootMoves = rootMoves.filter(function (m) { return m.type === self.die || m.piece === self.die; });
    if (!rootMoves.length) return null;
    // Variant goals the search does not know about: take an instant win, value checks / the hill.
    if (v === 'threecheck' || v === 'koth') {
      var us = c.turn(), mine = this.checksBy(this.turn());
      for (var w = 0; w < rootMoves.length; w++) {
        var mv0 = rootMoves[w];
        c._makeMove(mv0);
        var chk = c.inCheck(), ksq = c._kings[us];
        c._undoMove();
        var onHill = ksq !== undefined && HILL[FILES[ksq & 7] + (8 - (ksq >> 4))];
        if ((v === 'threecheck' && chk && mine >= 2) || (v === 'koth' && mv0.piece === 'k' && onHill)) {
          var al = function (i) { return FILES[i & 7] + (8 - (i >> 4)); };
          return { from: xy(al(mv0.from)), to: xy(al(mv0.to)), promo: mv0.promotion || null };
        }
      }
    }
    var maxDepth = [0, 1, 2, 3, 5][level] || 2;
    var noise = [0, 120, 35, 8, 0][level] || 0;
    var deadline = Date.now() + (timeMs || [0, 300, 700, 1500, 2500][level] || 1000);
    var search = new Search(c, deadline);
    var scored = rootMoves.map(function (m) { return { m: m, s: 0 }; });
    for (var depth = 1; depth <= maxDepth; depth++) {
      try {
        var alpha = -Infinity;
        var results = [];
        for (var i = 0; i < scored.length; i++) {
          c._makeMove(scored[i].m);
          var s = -search.negamax(depth - 1, -Infinity, noise ? Infinity : -alpha, 1);
          c._undoMove();
          results.push({ m: scored[i].m, s: s });
          if (s > alpha) alpha = s;
        }
        results.sort(function (a, b) { return b.s - a.s; });
        scored = results;
        if (scored[0].s > MATE - 100) break;
      } catch (e) {
        if (e.message !== 'timeout') throw e;
        break;
      }
    }
    var pick = scored[0];
    if (noise) {
      var top = scored[0].s;
      var pool = scored.filter(function (r) { return r.s >= top - noise; });
      pick = pool[Math.floor(Math.random() * pool.length)];
    }
    var mv = pick.m;
    var from = mv.from, to = mv.to;
    var alg = function (i) { return FILES[i & 7] + (8 - (i >> 4)); };
    return { from: xy(alg(from)), to: xy(alg(to)), promo: mv.promotion || null };
  };

  root.ClassicGame = ClassicGame;
  if (typeof module !== 'undefined' && module.exports) module.exports = ClassicGame;
})(typeof window !== 'undefined' ? window : globalThis);
