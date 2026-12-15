/*
 * Aurum Chess — Duck Chess (rules by Tim Paulden, 2016).
 * Every turn has two parts: move one of your pieces, then move the duck to
 * any other empty square. The duck blocks everyone and can't be captured.
 * There is no check: you win by capturing the king. A player who has no
 * move at all wins.
 * Coordinates: x = file 0..7 (a..h), y = rank 0..7 (1..8). Seats: 0 = White, 1 = Black.
 */
(function (root) {
  'use strict';

  var FILES = 'abcdefgh';
  var VAL = { p: 1, n: 3, b: 3.2, r: 5, q: 9, k: 100 };
  var KN = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  var KG = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
  var DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  var ORTH = [[1, 0], [-1, 0], [0, 1], [0, -1]];

  function sq(x, y) { return FILES[x] + (y + 1); }
  function inside(x, y) { return x >= 0 && y >= 0 && x < 8 && y < 8; }

  function startState() {
    var back = 'rnbqkbnr', b = [];
    for (var y = 0; y < 8; y++) { b[y] = []; for (var x = 0; x < 8; x++) b[y][x] = null; }
    for (var i = 0; i < 8; i++) {
      b[0][i] = { t: back[i], o: 0 }; b[1][i] = { t: 'p', o: 0 };
      b[7][i] = { t: back[i], o: 1 }; b[6][i] = { t: 'p', o: 1 };
    }
    return { b: b, turn: 0, castle: [{ k: true, q: true }, { k: true, q: true }], ep: null, duck: null, half: 0, kings: [true, true] };
  }
  function clone(s) {
    return {
      b: s.b.map(function (r) { return r.map(function (p) { return p ? { t: p.t, o: p.o } : null; }); }),
      turn: s.turn, castle: [{ k: s.castle[0].k, q: s.castle[0].q }, { k: s.castle[1].k, q: s.castle[1].q }],
      ep: s.ep ? s.ep.slice() : null, duck: s.duck ? s.duck.slice() : null, half: s.half, kings: s.kings.slice()
    };
  }
  function isDuck(s, x, y) { return !!s.duck && s.duck[0] === x && s.duck[1] === y; }
  function empty(s, x, y) { return !s.b[y][x] && !isDuck(s, x, y); }

  // Every move for `seat` (no check rules in Duck Chess).
  function genMoves(s, seat) {
    var out = [], x, y, p, i, d;
    function add(fx, fy, tx, ty, extra) {
      var m = { from: [fx, fy], to: [tx, ty], piece: s.b[fy][fx].t, captured: s.b[ty][tx] ? s.b[ty][tx].t : null };
      if (extra) for (var k in extra) m[k] = extra[k];
      out.push(m);
    }
    function slide(fx, fy, dirs, one) {
      dirs.forEach(function (dv) {
        var tx = fx + dv[0], ty = fy + dv[1];
        while (inside(tx, ty) && !isDuck(s, tx, ty)) {
          var t = s.b[ty][tx];
          if (t) { if (t.o !== seat) add(fx, fy, tx, ty); break; }
          add(fx, fy, tx, ty);
          if (one) break;
          tx += dv[0]; ty += dv[1];
        }
      });
    }
    for (y = 0; y < 8; y++) for (x = 0; x < 8; x++) {
      p = s.b[y][x];
      if (!p || p.o !== seat) continue;
      if (p.t === 'p') {
        d = seat === 0 ? 1 : -1;
        var last = seat === 0 ? 7 : 0, home = seat === 0 ? 1 : 6, ny = y + d;
        if (inside(x, ny) && empty(s, x, ny)) {
          if (ny === last) ['q', 'r', 'b', 'n'].forEach(function (pr) { add(x, y, x, ny, { promo: pr }); });
          else {
            add(x, y, x, ny);
            if (y === home && empty(s, x, y + 2 * d)) add(x, y, x, y + 2 * d, { double: true });
          }
        }
        for (i = -1; i <= 1; i += 2) {
          var cx = x + i;
          if (!inside(cx, ny)) continue;
          var t = s.b[ny][cx];
          if (t && t.o !== seat) {
            if (ny === last) ['q', 'r', 'b', 'n'].forEach(function (pr) { add(x, y, cx, ny, { promo: pr }); });
            else add(x, y, cx, ny);
          } else if (!t && s.ep && s.ep[0] === cx && s.ep[1] === ny && !isDuck(s, cx, ny)) {
            add(x, y, cx, ny, { ep: true });
            out[out.length - 1].captured = 'p';
          }
        }
      } else if (p.t === 'n') slide(x, y, KN, true);
      else if (p.t === 'b') slide(x, y, DIAG);
      else if (p.t === 'r') slide(x, y, ORTH);
      else if (p.t === 'q') slide(x, y, DIAG.concat(ORTH));
      else if (p.t === 'k') {
        slide(x, y, KG, true);
        var r = seat === 0 ? 0 : 7;
        if (y === r && x === 4) {
          var rk = s.b[r][7], rq = s.b[r][0];
          if (s.castle[seat].k && rk && rk.t === 'r' && rk.o === seat && empty(s, 5, r) && empty(s, 6, r)) add(x, y, 6, r, { castle: 'k' });
          if (s.castle[seat].q && rq && rq.t === 'r' && rq.o === seat && empty(s, 1, r) && empty(s, 2, r) && empty(s, 3, r)) add(x, y, 2, r, { castle: 'q' });
        }
      }
    }
    return out;
  }

  // Apply a piece move to a state (in place). Returns the captured piece, if any.
  function apply(s, m) {
    var fx = m.from[0], fy = m.from[1], tx = m.to[0], ty = m.to[1];
    var p = s.b[fy][fx], cap = s.b[ty][tx];
    if (m.ep) { cap = s.b[fy][tx]; s.b[fy][tx] = null; }
    s.b[ty][tx] = m.promo ? { t: m.promo, o: p.o } : p;
    s.b[fy][fx] = null;
    if (m.castle) {
      var r = ty;
      if (m.castle === 'k') { s.b[r][5] = s.b[r][7]; s.b[r][7] = null; }
      else { s.b[r][3] = s.b[r][0]; s.b[r][0] = null; }
    }
    if (p.t === 'k') { s.castle[p.o].k = false; s.castle[p.o].q = false; }
    [[0, 0, 0, 'q'], [7, 0, 0, 'k'], [0, 7, 1, 'q'], [7, 7, 1, 'k']].forEach(function (c) {
      if ((fx === c[0] && fy === c[1]) || (tx === c[0] && ty === c[1])) s.castle[c[2]][c[3]] = false;
    });
    s.ep = m.double ? [fx, (fy + ty) / 2] : null;
    s.half = (p.t === 'p' || cap) ? 0 : s.half + 1;
    if (cap && cap.t === 'k') s.kings[cap.o] = false;
    return cap;
  }

  function DuckGame() {
    this.size = 8;
    this.seatCount = 2;
    this.variant = 'duck';
    this.s = startState();
    this.phase = 'move'; // 'move' | 'duck'
    this.pending = null; // the half-finished record while the duck waits
    this.snaps = [clone(this.s)];
    this.history = [];
    this.forced = null;
  }
  DuckGame.SEAT_NAMES = ['White', 'Black'];
  DuckGame.sq = sq;
  var P = DuckGame.prototype;

  P.isValid = function (x, y) { return inside(x, y); };
  P.pieceAt = function (x, y) {
    if (isDuck(this.s, x, y)) return { t: 'd', o: -1, dead: false, duck: true };
    var p = this.s.b[y][x];
    return p ? { t: p.t, o: p.o, dead: false } : null;
  };
  P.turn = function () { return this.s.turn; };
  P.isEnemy = function (a, b) { return a !== b; };
  P.duckAt = function () { return this.s.duck ? this.s.duck.slice() : null; };

  P.legalMovesFrom = function (x, y) {
    if (this.isOver() || this.phase !== 'move') return [];
    var p = this.s.b[y][x];
    if (!p || p.o !== this.s.turn) return [];
    var seen = {};
    return genMoves(this.s, this.s.turn).filter(function (m) {
      if (m.from[0] !== x || m.from[1] !== y) return false;
      var k = m.to.join(); if (seen[k]) return false; seen[k] = true; return true;
    }).map(function (m) { return { to: m.to, promo: !!m.promo, capture: !!m.captured, castle: !!m.castle }; });
  };

  // Squares the duck may move to right now.
  P.duckTargets = function () {
    if (this.phase !== 'duck') return [];
    var out = [];
    for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) if (empty(this.s, x, y)) out.push([x, y]);
    return out;
  };

  P._san = function (m, seat) {
    if (m.castle) return m.castle === 'k' ? 'O-O' : 'O-O-O';
    var s = '';
    if (m.piece === 'p') { if (m.captured) s = FILES[m.from[0]] + 'x'; }
    else {
      s = m.piece.toUpperCase();
      var twins = genMoves(this.s, seat).filter(function (o) {
        return o.piece === m.piece && o.to[0] === m.to[0] && o.to[1] === m.to[1] && (o.from[0] !== m.from[0] || o.from[1] !== m.from[1]);
      });
      if (twins.length) s += twins.some(function (o) { return o.from[0] === m.from[0]; }) ? sq(m.from[0], m.from[1]) : FILES[m.from[0]];
      if (m.captured) s += 'x';
    }
    s += sq(m.to[0], m.to[1]);
    if (m.promo) s += '=' + m.promo.toUpperCase();
    return s;
  };

  P.move = function (from, to, promo) {
    if (this.isOver() || this.phase !== 'move') return null;
    var seat = this.s.turn;
    var cands = genMoves(this.s, seat).filter(function (m) {
      return m.from[0] === from[0] && m.from[1] === from[1] && m.to[0] === to[0] && m.to[1] === to[1];
    });
    if (!cands.length) return null;
    var m = cands.filter(function (c) { return !c.promo || c.promo === (promo || 'q'); })[0] || cands[0];
    var san = this._san(m, seat);
    var cap = apply(this.s, m);
    var rec = {
      seat: seat, san: san, piece: m.piece, promo: m.promo || null, from: m.from, to: m.to,
      captured: cap ? { t: cap.t, o: cap.o, dead: false } : null, check: false, events: [], duck: null
    };
    if (cap && cap.t === 'k') {
      rec.san += '#';
      rec.events.push({ type: 'mate', seat: cap.o });
      this._finish(rec);
      return rec;
    }
    this.phase = 'duck';
    this.pending = rec;
    return rec;
  };

  P.placeDuck = function (x, y) {
    if (this.phase !== 'duck' || !inside(x, y) || !empty(this.s, x, y)) return null;
    var rec = this.pending;
    this.s.duck = [x, y];
    rec.duck = [x, y];
    rec.san += '@' + sq(x, y);
    this._finish(rec);
    return rec;
  };

  P._finish = function (rec) {
    this.s.turn = 1 - this.s.turn;
    this.phase = 'move';
    this.pending = null;
    this.history.push(rec);
    this.snaps.push(clone(this.s));
  };

  P.lastMove = function () {
    var h = this.pending || this.history[this.history.length - 1];
    return h && h.from ? { from: h.from, to: h.to } : null;
  };
  // No check in Duck Chess, but show a king that is en prise to the side that just moved.
  P.kingInCheck = function () {
    if (this.isOver() || this.phase !== 'move') return [];
    var me = this.s.turn, out = [];
    genMoves(this.s, 1 - me).forEach(function (m) { if (m.captured === 'k') out.push(m.to); });
    return out.length ? [out[0]] : [];
  };

  P.result = function () {
    if (this.forced) return this.forced;
    if (!this.s.kings[0]) return { winners: [1], reason: 'king captured' };
    if (!this.s.kings[1]) return { winners: [0], reason: 'king captured' };
    if (this.phase === 'move' && !genMoves(this.s, this.s.turn).length) return { winners: [this.s.turn], reason: 'no moves left (that wins in Duck Chess)' };
    if (this.s.half >= 100) return { winners: [], draw: true, reason: 'fifty-move rule' };
    return null;
  };
  P.isOver = function () { return !!this.result(); };

  P.forfeit = function (seat, reason) {
    if (this.isOver()) return null;
    this._cancelPending();
    this.forced = { winners: [1 - seat], reason: reason };
    var rec = { seat: seat, san: reason === 'timeout' ? '(time)' : '(resigns)', events: [], meta: true };
    this.history.push(rec);
    this.snaps.push(clone(this.s));
    return rec;
  };
  P.agreeDraw = function () {
    if (this.isOver()) return;
    this._cancelPending();
    this.forced = { winners: [], draw: true, reason: 'agreement' };
    this.history.push({ seat: this.s.turn, san: '(draw agreed)', events: [], meta: true });
    this.snaps.push(clone(this.s));
  };
  P._cancelPending = function () {
    if (this.phase !== 'duck') return false;
    this.s = clone(this.snaps[this.snaps.length - 1]);
    this.phase = 'move'; this.pending = null;
    return true;
  };

  P.undo = function () {
    if (this._cancelPending()) return true;
    if (!this.history.length) return false;
    var last = this.history.pop();
    this.snaps.pop();
    if (last.meta) this.forced = null;
    this.s = clone(this.snaps[this.snaps.length - 1]);
    return true;
  };
  P.canUndo = function () { return this.history.length > 0 || this.phase === 'duck'; };
  P.plyCount = function () { return this.history.length; };

  P.viewAt = function (ply) {
    var st = this.snaps[Math.min(ply, this.snaps.length - 1)];
    var h = ply > 0 ? this.history[ply - 1] : null;
    return {
      pieceAt: function (x, y) {
        if (isDuck(st, x, y)) return { t: 'd', o: -1, dead: false, duck: true };
        var p = st.b[y][x]; return p ? { t: p.t, o: p.o, dead: false } : null;
      },
      lastMove: h && h.from ? { from: h.from, to: h.to } : null,
      checks: []
    };
  };

  // FEN with the duck written as '*' (the common Duck Chess convention).
  P.fen = function () {
    var s = this.s, rows = [];
    for (var y = 7; y >= 0; y--) {
      var r = '', e = 0;
      for (var x = 0; x < 8; x++) {
        var p = s.b[y][x], ch = isDuck(s, x, y) ? '*' : p ? (p.o === 0 ? p.t.toUpperCase() : p.t) : '';
        if (!ch) e++; else { if (e) { r += e; e = 0; } r += ch; }
      }
      if (e) r += e;
      rows.push(r);
    }
    var c = (s.castle[0].k ? 'K' : '') + (s.castle[0].q ? 'Q' : '') + (s.castle[1].k ? 'k' : '') + (s.castle[1].q ? 'q' : '');
    var moveNo = Math.floor(this.history.filter(function (h) { return !h.meta; }).length / 2) + 1;
    return rows.join('/') + ' ' + (s.turn ? 'b' : 'w') + ' ' + (c || '-') + ' ' + (s.ep ? sq(s.ep[0], s.ep[1]) : '-') + ' ' + s.half + ' ' + moveNo;
  };

  P.pgn = function (headers) {
    var r = this.result();
    var res = !r ? '*' : r.draw ? '1/2-1/2' : r.winners[0] === 0 ? '1-0' : '0-1';
    var hs = Object.assign({ Variant: 'Duck Chess' }, headers || {}, { Result: res });
    var out = Object.keys(hs).map(function (k) { return '[' + k + ' "' + String(hs[k]).replace(/["\\]/g, '') + '"]'; }).join('\n') + '\n\n';
    var moves = this.history.filter(function (h) { return !h.meta; }), s = [];
    moves.forEach(function (h, i) { if (i % 2 === 0) s.push((i / 2 + 1) + '.'); s.push(h.san); });
    return out + s.join(' ') + ' ' + res;
  };

  P.serialize = function () {
    return {
      kind: 'duck', forced: this.forced,
      history: this.history.map(function (h) { return h.meta ? h : { seat: h.seat, san: h.san, from: h.from, to: h.to, promo: h.promo, duck: h.duck }; })
    };
  };
  DuckGame.deserialize = function (d) {
    var g = new DuckGame();
    (d.history || []).forEach(function (h) {
      if (h.meta) { g.history.push(h); g.snaps.push(clone(g.s)); return; }
      var rec = g.move(h.from, h.to, h.promo);
      if (!rec) throw new Error('bad saved move ' + h.san);
      if (g.phase === 'duck') {
        if (!h.duck || !g.placeDuck(h.duck[0], h.duck[1])) throw new Error('bad saved duck ' + h.san);
      }
    });
    g.forced = d.forced || null;
    return g;
  };

  /* ---------------- coaching ---------------- */
  P.threatsAgainst = function (seat) {
    var s = this.s, res = [];
    genMoves(s, 1 - seat).forEach(function (m) {
      if (!m.captured || m.captured === 'k') return;
      var defended = genMoves(withoutPiece(s, m.to), seat).some(function (o) { return o.to[0] === m.to[0] && o.to[1] === m.to[1]; });
      var gain = defended ? VAL[m.captured] - VAL[m.piece] : VAL[m.captured];
      if (gain > 0.5) res.push({ from: m.from, to: m.to, attacker: m.piece, victim: m.captured, gain: Math.round(gain) });
    });
    return res.sort(function (a, b) { return b.gain - a.gain; });
  };
  P.mateThreat = function () { return null; };

  // A copy where the square holds a dummy enemy (so "defended?" can be asked by pseudo moves).
  function withoutPiece(s, at) {
    var c = clone(s), p = c.b[at[1]][at[0]];
    if (p) c.b[at[1]][at[0]] = { t: 'p', o: 1 - p.o };
    return c;
  }

  /* ---------------- computer opponent ---------------- */
  function material(s, seat) {
    var v = 0;
    for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
      var p = s.b[y][x];
      if (!p) continue;
      var pv = VAL[p.t];
      if (p.t === 'n' || p.t === 'b') pv += 0.12 - 0.04 * (Math.abs(3.5 - x) + Math.abs(3.5 - y));
      if (p.t === 'p') pv += 0.05 * (p.o === 0 ? y - 1 : 6 - y) * (x > 1 && x < 6 ? 1.4 : 1);
      v += p.o === seat ? pv : -pv;
    }
    return v;
  }
  // Best gain the side to move can get with one capture (roughly: victim minus a recapture).
  function bestThreat(s, seat) {
    var best = 0, moves = genMoves(s, seat);
    if (!moves.length) return -1000; // that side would win by having no move
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      if (!m.captured) continue;
      if (m.captured === 'k') return 100;
      var defended = genMoves(withoutPiece(s, m.to), 1 - seat).some(function (o) { return o.to[0] === m.to[0] && o.to[1] === m.to[1]; });
      var g = VAL[m.captured] - (defended ? VAL[m.piece] : 0);
      if (g > best) best = g;
    }
    return best;
  }
  function duckCandidates(s, seat) {
    // Squares that block the opponent's captures, sit next to their king, or in front of their pawns.
    var opp = 1 - seat, set = {}, out = [];
    function add(x, y) { if (inside(x, y) && empty(s, x, y) && !set[x + ',' + y]) { set[x + ',' + y] = 1; out.push([x, y]); } }
    genMoves(s, opp).forEach(function (m) {
      if (!m.captured) return;
      var dx = Math.sign(m.to[0] - m.from[0]), dy = Math.sign(m.to[1] - m.from[1]);
      if (m.piece === 'n' || m.piece === 'p' || m.piece === 'k') return;
      for (var x = m.from[0] + dx, y = m.from[1] + dy; x !== m.to[0] || y !== m.to[1]; x += dx, y += dy) add(x, y);
    });
    for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
      var p = s.b[y][x];
      if (p && p.o === opp && p.t === 'k') KG.forEach(function (d) { add(x + d[0], y + d[1]); });
      if (p && p.o === opp && p.t === 'p') add(x, y + (opp === 0 ? 1 : -1));
    }
    for (var k = 0; k < 6; k++) add(Math.floor(Math.random() * 8), Math.floor(Math.random() * 8));
    if (!out.length) for (y = 0; y < 8 && !out.length; y++) for (x = 0; x < 8; x++) if (empty(s, x, y)) { out.push([x, y]); break; }
    return out;
  }

  P.bestMove = function (level) {
    level = level || 2;
    if (this.isOver()) return null;
    var seat = this.s.turn, self = this;
    var moves = genMoves(this.s, seat);
    if (!moves.length) return null;
    var noise = [0, 2.5, 0.8, 0.25, 0][level] || 0;
    var best = null;
    for (var i = 0; i < moves.length; i++) {
      var m = moves[i];
      if (m.captured === 'k') return { from: m.from, to: m.to, promo: m.promo || null, duck: null };
      if (m.promo && m.promo !== 'q' && level > 1) continue;
      var s = clone(this.s);
      apply(s, m);
      var mat = material(s, seat);
      var ducks = level <= 1 ? duckCandidates(s, seat).slice(0, 4) : duckCandidates(s, seat);
      var pick = null;
      for (var j = 0; j < ducks.length; j++) {
        s.duck = ducks[j];
        var threat = bestThreat(s, 1 - seat);
        // Fewer opponent options is a small bonus: the duck is a wall.
        var sc = mat - (threat > 0 ? threat * 0.9 : threat === -1000 ? 1000 : 0);
        if (!pick || sc > pick.sc) pick = { sc: sc, duck: ducks[j] };
      }
      var score = pick.sc + (noise ? (Math.random() - 0.5) * noise : 0);
      if (!best || score > best.score) best = { score: score, m: m, duck: pick.duck };
    }
    void self;
    return { from: best.m.from, to: best.m.to, promo: best.m.promo || null, duck: best.duck };
  };

  root.DuckGame = DuckGame;
  if (typeof module !== 'undefined' && module.exports) module.exports = DuckGame;
})(typeof window !== 'undefined' ? window : globalThis);
