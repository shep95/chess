/*
 * Aurum Chess — four-player engine (Free-for-all and 2v2 Teams).
 *
 * Board: 14x14 with the 3x3 corners removed (160 playable squares).
 * Coordinates: x = file 0..13 (a..n), y = rank 0..13 (1..14).
 * Seats (clockwise turn order): 0 Red (bottom), 1 Blue (left),
 * 2 Yellow (top), 3 Green (right). Teams: Red+Yellow vs Blue+Green.
 *
 * Rules follow the widely played chess.com-style four-player variant:
 *  - normal piece moves, pawns move "forward" away from their own side
 *  - pawns promote on the 8th rank (configurable: 8th or 11th)
 *  - castling both ways; no en passant
 *  - a player with no legal moves is eliminated (checkmate or stalemate);
 *    their pieces turn grey and stay on the board as obstacles
 *  - FFA scoring: P 1, N 3, B 5, R 5, Q 9 (promoted queen 1),
 *    checkmate +20, stalemated player +20; grey pieces are worth 0
 *  - Teams: the first checkmate decides the game, stalemate is a draw
 */
(function (root) {
  'use strict';

  var N = 14;
  var FILES = 'abcdefghijklmn';
  var SEAT_NAMES = ['Red', 'Blue', 'Yellow', 'Green'];
  var VALUES = { p: 1, n: 3, b: 5, r: 5, q: 9, k: 0 };
  var FWD = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  // Back-row origin (the player's leftmost square) and "right" vector.
  var BASE = [[3, 0], [0, 10], [10, 13], [13, 3]];
  var RIGHT = [[1, 0], [0, -1], [-1, 0], [0, 1]];
  var BACK = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
  var KNIGHT = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  var DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  var ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  var ALL8 = DIAG.concat(ORTHO);

  function valid(x, y) {
    return x >= 0 && y >= 0 && x < N && y < N && !((x < 3 || x > 10) && (y < 3 || y > 10));
  }
  function idx(x, y) { return y * N + x; }
  function sqName(x, y) { return FILES[x] + (y + 1); }
  function team(seat) { return seat % 2; }
  function rel(seat, x, y) {
    return seat === 0 ? y : seat === 1 ? x : seat === 2 ? 13 - y : 13 - x;
  }
  function captureDirs(seat) {
    var f = FWD[seat];
    return f[0] === 0 ? [[1, f[1]], [-1, f[1]]] : [[f[0], 1], [f[0], -1]];
  }

  function initialBoard() {
    var b = new Array(N * N).fill(null);
    for (var s = 0; s < 4; s++) {
      for (var i = 0; i < 8; i++) {
        var x = BASE[s][0] + RIGHT[s][0] * i, y = BASE[s][1] + RIGHT[s][1] * i;
        b[idx(x, y)] = { t: BACK[i], o: s };
        b[idx(x + FWD[s][0], y + FWD[s][1])] = { t: 'p', o: s };
      }
    }
    return b;
  }

  function FourGame(opts) {
    opts = opts || {};
    this.mode = opts.mode === 'teams' ? 'teams' : 'ffa';
    this.promoRank = opts.promoRank === 11 ? 11 : 8;
    this.winCondition = opts.winCondition === 'survival' ? 'survival' : 'points';
    this.size = N;
    this.seatCount = 4;
    this.state = {
      board: initialBoard(),
      turn: 0,
      alive: [true, true, true, true],
      score: [0, 0, 0, 0],
      out: [null, null, null, null],
      ply: 0,
      lastMove: null,
      over: false,
      result: null,
      checks: [false, false, false, false]
    };
    this.history = [];   // notation records
    this.snapshots = []; // state before each ply
  }

  FourGame.SEAT_NAMES = SEAT_NAMES;
  FourGame.valid = valid;
  FourGame.team = team;
  FourGame.sqName = sqName;

  var P = FourGame.prototype;

  P.isValid = function (x, y) { return valid(x, y); };
  P.pieceAt = function (x, y) {
    var p = this.state.board[idx(x, y)];
    return p ? { t: p.t, o: p.o, dead: !!p.d } : null;
  };
  P.turn = function () { return this.state.turn; };
  P.isOver = function () { return this.state.over; };
  P.isEnemy = function (a, b) {
    if (a === b) return false;
    return this.mode === 'teams' ? team(a) !== team(b) : true;
  };

  // Seats whose (live) pieces threaten `seat`.
  P._attackers = function (seat) {
    var res = [];
    for (var s = 0; s < 4; s++) if (s !== seat && this.state.alive[s] && this.isEnemy(seat, s)) res.push(s);
    return res;
  };

  // Is square (x,y) attacked by any live piece of an enemy of `seat`?
  // Returns the list of attacking seats (empty if safe).
  P._attackedBy = function (board, x, y, seat, firstOnly) {
    var enemies = this._attackers(seat);
    var found = [];
    function add(o) {
      if (found.indexOf(o) < 0) found.push(o);
    }
    function isEnemyLive(p) {
      return p && !p.d && enemies.indexOf(p.o) >= 0;
    }
    var i, d, nx, ny, p;
    for (i = 0; i < 8; i++) {
      nx = x + KNIGHT[i][0]; ny = y + KNIGHT[i][1];
      if (valid(nx, ny)) {
        p = board[idx(nx, ny)];
        if (isEnemyLive(p) && p.t === 'n') { add(p.o); if (firstOnly) return found; }
      }
    }
    for (i = 0; i < 8; i++) {
      d = ALL8[i];
      var diag = i < 4;
      nx = x + d[0]; ny = y + d[1];
      var dist = 1;
      while (valid(nx, ny)) {
        p = board[idx(nx, ny)];
        if (p) {
          if (isEnemyLive(p)) {
            if (p.t === 'q' || (diag && p.t === 'b') || (!diag && p.t === 'r') || (dist === 1 && p.t === 'k')) {
              add(p.o); if (firstOnly) return found;
            }
          }
          break;
        }
        nx += d[0]; ny += d[1]; dist++;
      }
    }
    for (i = 0; i < enemies.length; i++) {
      var o = enemies[i], cd = captureDirs(o);
      for (var j = 0; j < 2; j++) {
        nx = x - cd[j][0]; ny = y - cd[j][1];
        if (valid(nx, ny)) {
          p = board[idx(nx, ny)];
          if (p && !p.d && p.o === o && p.t === 'p') { add(o); if (firstOnly) return found; }
        }
      }
    }
    return found;
  };

  P._kingSquare = function (board, seat) {
    for (var i = 0; i < board.length; i++) {
      var p = board[i];
      if (p && p.o === seat && p.t === 'k' && !p.d) return [i % N, Math.floor(i / N)];
    }
    return null;
  };

  P._inCheck = function (board, seat) {
    var k = this._kingSquare(board, seat);
    return k ? this._attackedBy(board, k[0], k[1], seat, true).length > 0 : false;
  };

  P._canCapture = function (seat, target) {
    if (!target) return false;
    if (target.d) return true;            // grey pieces are fair game (0 points)
    if (target.t === 'k') return false;   // live kings are never captured
    return this.isEnemy(seat, target.o);
  };

  P._pseudoMoves = function (board, seat, onlyFrom) {
    var moves = [], self = this;
    function push(fx, fy, tx, ty, extra) {
      var m = { from: [fx, fy], to: [tx, ty], captured: board[idx(tx, ty)] };
      if (extra) for (var k in extra) m[k] = extra[k];
      moves.push(m);
    }
    for (var y = 0; y < N; y++) for (var x = 0; x < N; x++) {
      if (onlyFrom && (onlyFrom[0] !== x || onlyFrom[1] !== y)) continue;
      var p = board[idx(x, y)];
      if (!p || p.d || p.o !== seat) continue;
      var nx, ny, t, i, d;
      if (p.t === 'p') {
        var f = FWD[seat];
        nx = x + f[0]; ny = y + f[1];
        if (valid(nx, ny) && !board[idx(nx, ny)]) {
          push(x, y, nx, ny, self._promoFlag(seat, nx, ny));
          var n2x = nx + f[0], n2y = ny + f[1];
          if (!p.m && valid(n2x, n2y) && !board[idx(n2x, n2y)]) push(x, y, n2x, n2y);
        }
        var cd = captureDirs(seat);
        for (i = 0; i < 2; i++) {
          nx = x + cd[i][0]; ny = y + cd[i][1];
          if (valid(nx, ny) && self._canCapture(seat, board[idx(nx, ny)])) push(x, y, nx, ny, self._promoFlag(seat, nx, ny));
        }
      } else if (p.t === 'n' || p.t === 'k') {
        var steps = p.t === 'n' ? KNIGHT : ALL8;
        for (i = 0; i < 8; i++) {
          nx = x + steps[i][0]; ny = y + steps[i][1];
          if (!valid(nx, ny)) continue;
          t = board[idx(nx, ny)];
          if (!t || self._canCapture(seat, t)) push(x, y, nx, ny);
        }
      } else {
        var dirs = p.t === 'b' ? DIAG : p.t === 'r' ? ORTHO : ALL8;
        for (i = 0; i < dirs.length; i++) {
          d = dirs[i]; nx = x + d[0]; ny = y + d[1];
          while (valid(nx, ny)) {
            t = board[idx(nx, ny)];
            if (!t) push(x, y, nx, ny);
            else { if (self._canCapture(seat, t)) push(x, y, nx, ny); break; }
            nx += d[0]; ny += d[1];
          }
        }
      }
    }
    return moves;
  };

  P._promoFlag = function (seat, x, y) {
    return rel(seat, x, y) === this.promoRank - 1 ? { promo: true } : null;
  };

  P._castleMoves = function (board, seat) {
    var res = [];
    var k = this._kingSquare(board, seat);
    if (!k) return res;
    var king = board[idx(k[0], k[1])];
    if (king.m || this._inCheck(board, seat)) return res;
    var r = RIGHT[seat];
    var dirs = [r, [-r[0], -r[1]]];
    for (var di = 0; di < 2; di++) {
      var d = dirs[di];
      var x = k[0] + d[0], y = k[1] + d[1], clear = true, steps = 0;
      while (valid(x, y)) {
        var p = board[idx(x, y)];
        if (p) {
          if (p.t === 'r' && p.o === seat && !p.m && !p.d && steps >= 2 && clear) {
            var p1 = [k[0] + d[0], k[1] + d[1]], p2 = [k[0] + 2 * d[0], k[1] + 2 * d[1]];
            if (!this._attackedBy(board, p1[0], p1[1], seat, true).length &&
                !this._attackedBy(board, p2[0], p2[1], seat, true).length) {
              res.push({ from: k.slice(), to: p2, captured: null, castle: { from: [x, y], to: p1 } });
            }
          }
          break;
        }
        steps++; x += d[0]; y += d[1];
      }
    }
    return res;
  };

  P._apply = function (board, m, promoType) {
    var b = board.slice();
    var from = idx(m.from[0], m.from[1]), to = idx(m.to[0], m.to[1]);
    var p = b[from];
    var np = { t: p.t, o: p.o, m: true };
    if (p.pq) np.pq = true;
    if (m.promo) { np.t = promoType || 'q'; np.pq = true; }
    b[from] = null;
    b[to] = np;
    if (m.castle) {
      var rf = idx(m.castle.from[0], m.castle.from[1]), rt = idx(m.castle.to[0], m.castle.to[1]);
      b[rt] = { t: 'r', o: p.o, m: true };
      b[rf] = null;
    }
    return b;
  };

  P._legalMoves = function (board, seat, onlyFrom) {
    var self = this;
    var moves = this._pseudoMoves(board, seat, onlyFrom);
    if (!onlyFrom || (board[idx(onlyFrom[0], onlyFrom[1])] || {}).t === 'k') {
      moves = moves.concat(this._castleMoves(board, seat));
    }
    return moves.filter(function (m) {
      return !self._inCheck(self._apply(board, m), seat);
    });
  };

  /* ---------- public API used by the UI ---------- */

  P.legalMovesFrom = function (x, y) {
    var s = this.state;
    if (s.over) return [];
    var p = s.board[idx(x, y)];
    if (!p || p.d || p.o !== s.turn) return [];
    return this._legalMoves(s.board, s.turn, [x, y]).map(function (m) {
      return { to: m.to, promo: !!m.promo, capture: !!m.captured, castle: !!m.castle };
    });
  };

  P.allLegalMoves = function () {
    return this._legalMoves(this.state.board, this.state.turn);
  };

  P.kingInCheck = function () {
    var res = [];
    for (var s = 0; s < 4; s++) {
      if (!this.state.alive[s]) continue;
      if (this._inCheck(this.state.board, s)) res.push(this._kingSquare(this.state.board, s));
    }
    return res;
  };

  P._snapshot = function () {
    return JSON.parse(JSON.stringify(this.state));
  };

  P.move = function (from, to, promoType) {
    var s = this.state;
    if (s.over) return null;
    var seat = s.turn;
    var cands = this._legalMoves(s.board, seat, from).filter(function (m) {
      return m.to[0] === to[0] && m.to[1] === to[1];
    });
    if (!cands.length) return null;
    var m = cands[0];
    this.snapshots.push(this._snapshot());

    var piece = s.board[idx(from[0], from[1])];
    var captured = m.captured;
    var points = 0;
    if (captured && !captured.d && this.mode === 'ffa') {
      points = captured.pq ? 1 : VALUES[captured.t];
    }
    s.board = this._apply(s.board, m, promoType);
    s.score[seat] += points;
    s.lastMove = { from: m.from, to: m.to };
    s.ply++;

    var san;
    if (m.castle) {
      var dist = Math.abs(m.castle.from[0] - m.from[0]) + Math.abs(m.castle.from[1] - m.from[1]);
      san = dist === 3 ? 'O-O' : 'O-O-O';
    } else {
      san = (piece.t === 'p' ? '' : piece.t.toUpperCase()) + sqName(from[0], from[1]) +
        (captured ? 'x' : '-') + sqName(to[0], to[1]) +
        (m.promo ? '=' + (promoType || 'q').toUpperCase() : '');
    }
    var record = { seat: seat, san: san, from: m.from.slice(), to: m.to.slice(), promo: m.promo ? (promoType || 'q') : null, castle: m.castle ? { from: m.castle.from, to: m.castle.to } : null, captured: captured ? { t: captured.t, o: captured.o, dead: !!captured.d } : null, points: points, events: [] };

    // checks given
    var checked = [];
    for (var o = 0; o < 4; o++) {
      if (o !== seat && s.alive[o] && this.isEnemy(seat, o) && this._inCheck(s.board, o)) checked.push(o);
    }
    if (checked.length) record.san += '+';
    record.check = checked.length > 0;

    this._advance(seat, record);
    if (record.events.some(function (e) { return e.type === 'mate'; })) {
      record.san = record.san.replace(/\+$/, '') + '#';
    }
    this.history.push(record);
    return record;
  };

  P._nextAlive = function (from) {
    for (var i = 1; i <= 4; i++) {
      var n = (from + i) % 4;
      if (this.state.alive[n]) return n;
    }
    return -1;
  };

  P._eliminate = function (seat, reason, record) {
    var s = this.state;
    s.alive[seat] = false;
    s.out[seat] = reason;
    for (var i = 0; i < s.board.length; i++) {
      var p = s.board[i];
      if (p && p.o === seat) s.board[i] = { t: p.t, o: p.o, m: p.m, d: true };
    }
    if (record) record.events.push({ type: reason === 'checkmate' ? 'mate' : reason, seat: seat });
  };

  P._aliveCount = function () {
    return this.state.alive.filter(Boolean).length;
  };

  P._checkFfaEnd = function () {
    var s = this.state;
    if (this.mode !== 'ffa' || this._aliveCount() > 1) return false;
    var last = s.alive.indexOf(true);
    var winners;
    if (this.winCondition === 'survival') {
      winners = last >= 0 ? [last] : [];
    } else {
      var best = Math.max.apply(null, s.score);
      winners = [];
      for (var i = 0; i < 4; i++) if (s.score[i] === best) winners.push(i);
    }
    s.over = true;
    s.result = { winners: winners, reason: this.winCondition === 'survival' ? 'last king standing' : 'most points' };
    return true;
  };

  // After `mover` has moved: find the next player who can move, eliminating
  // any players who are checkmated or stalemated along the way.
  P._advance = function (mover, record) {
    var s = this.state;
    var cur = mover;
    for (var guard = 0; guard < 5; guard++) {
      if (this.mode === 'ffa' && this._checkFfaEnd()) return;
      var next = this._nextAlive(cur);
      if (next < 0) return;
      var moves = this._legalMoves(s.board, next);
      if (moves.length) { s.turn = next; return; }
      var k = this._kingSquare(s.board, next);
      var attackers = k ? this._attackedBy(s.board, k[0], k[1], next, false) : [];
      if (attackers.length) {
        if (this.mode === 'teams') {
          this._eliminate(next, 'checkmate', record);
          s.over = true;
          s.result = { winners: [0, 1, 2, 3].filter(function (q) { return team(q) !== team(next); }), reason: 'checkmate' };
          s.turn = next;
          return;
        }
        var scorer = attackers.indexOf(mover) >= 0 ? mover : attackers[0];
        s.score[scorer] += 20;
        this._eliminate(next, 'checkmate', record);
      } else {
        if (this.mode === 'teams') {
          s.over = true;
          s.result = { winners: [], reason: 'stalemate', draw: true };
          s.turn = next;
          record.events.push({ type: 'stalemate', seat: next });
          return;
        }
        s.score[next] += 20;
        this._eliminate(next, 'stalemate', record);
      }
      cur = next;
    }
  };

  // Resign / timeout. Eliminates the seat (FFA) or ends the game (Teams).
  P.forfeit = function (seat, reason) {
    var s = this.state;
    if (s.over || !s.alive[seat]) return null;
    this.snapshots.push(this._snapshot());
    var record = { seat: seat, san: reason === 'timeout' ? '(time)' : '(resigns)', events: [], meta: true, reason: reason };
    if (this.mode === 'teams') {
      this._eliminate(seat, reason, record);
      s.over = true;
      s.result = { winners: [0, 1, 2, 3].filter(function (q) { return team(q) !== team(seat); }), reason: reason };
    } else {
      this._eliminate(seat, reason, record);
      if (!this._checkFfaEnd() && s.turn === seat) this._advance(seat, record);
    }
    this.history.push(record);
    return record;
  };

  P.agreeDraw = function () {
    var s = this.state;
    if (s.over) return;
    this.snapshots.push(this._snapshot());
    this.history.push({ seat: s.turn, san: '(draw agreed)', events: [], meta: true, draw: true });
    s.over = true;
    s.result = { winners: [], reason: 'agreement', draw: true };
  };

  P.undo = function () {
    if (!this.snapshots.length) return false;
    this.state = this.snapshots.pop();
    this.history.pop();
    return true;
  };

  P.canUndo = function () { return this.snapshots.length > 0; };

  P.plyCount = function () { return this.history.length; };

  // State after `ply` plies (for review). ply = history.length means current.
  P.stateAt = function (ply) {
    return ply >= this.snapshots.length ? this.state : this.snapshots[ply];
  };

  // Saved games store only the moves; the position is rebuilt by replaying.
  P.serialize = function () {
    return {
      kind: 'four', mode: this.mode, promoRank: this.promoRank, winCondition: this.winCondition,
      moves: this.history.map(function (h) {
        if (h.meta) return h.draw ? { draw: true } : { forfeit: h.seat, reason: h.reason };
        return { from: h.from, to: h.to, promo: h.promo };
      })
    };
  };

  FourGame.deserialize = function (d) {
    var g = new FourGame({ mode: d.mode, promoRank: d.promoRank, winCondition: d.winCondition });
    (d.moves || []).forEach(function (m) {
      if (m.draw) g.agreeDraw();
      else if (m.forfeit !== undefined) g.forfeit(m.forfeit, m.reason);
      else if (!g.move(m.from, m.to, m.promo)) throw new Error('bad saved move');
    });
    return g;
  };

  /* ---------- coaching ---------- */
  // Captures enemies of `seat` could make right now against its live pieces.
  // gain = material lost if the capture happens (minus recapture value).
  var COACH_VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
  P.threatsAgainst = function (seat) {
    var s = this.state, self = this, res = [];
    for (var o = 0; o < 4; o++) {
      if (!s.alive[o] || !this.isEnemy(seat, o)) continue;
      this._legalMoves(s.board, o).forEach(function (m) {
        var v = m.captured;
        if (!v || v.d || v.o !== seat || v.t === 'k') return;
        var attacker = s.board[idx(m.from[0], m.from[1])];
        var b2 = self._apply(s.board, m);
        var defenders = self._attackedBy(b2, m.to[0], m.to[1], o, false).filter(function (d) {
          return d === seat || (self.mode === 'teams' && team(d) === team(seat));
        });
        var vv = v.pq ? 1 : COACH_VAL[v.t], av = attacker.pq ? 1 : COACH_VAL[attacker.t];
        var gain = defenders.length ? vv - av : vv;
        if (gain > 0) res.push({ from: m.from, to: m.to, attacker: attacker.t, attackerSeat: o, victim: v.t, gain: gain });
      });
    }
    return res.sort(function (a, b) { return b.gain - a.gain || COACH_VAL[a.attacker] - COACH_VAL[b.attacker]; });
  };

  /* ---------- simple bot ---------- */
  // One-ply search with safety checks: grabs material, avoids hanging
  // pieces, likes checks, promotions and central squares.
  P.botMove = function (level) {
    var s = this.state, seat = s.turn, self = this;
    var moves = this._legalMoves(s.board, seat);
    if (!moves.length) return null;
    level = level || 2;
    var best = null, bestScore = -Infinity;
    var threatenedBefore = {};
    for (var i = 0; i < s.board.length; i++) {
      var q = s.board[i];
      if (q && q.o === seat && !q.d && q.t !== 'k') {
        if (this._attackedBy(s.board, i % N, Math.floor(i / N), seat, true).length) threatenedBefore[i] = true;
      }
    }
    moves.forEach(function (m) {
      var piece = s.board[idx(m.from[0], m.from[1])];
      var val = piece.pq ? 1 : VALUES[piece.t] || 0;
      var score = 0;
      if (m.captured && !m.captured.d) score += 10 * (m.captured.pq ? 1 : VALUES[m.captured.t]);
      else if (m.captured) score += 0.5;
      if (m.promo) score += 40;
      if (m.castle) score += 3;
      var b2 = self._apply(s.board, m);
      if (level >= 2) {
        var attacked = self._attackedBy(b2, m.to[0], m.to[1], seat, true).length > 0;
        if (attacked && piece.t !== 'k') score -= 9 * (m.promo ? 9 : val || 1);
        if (threatenedBefore[idx(m.from[0], m.from[1])] && !attacked) score += 6 * val;
        for (var o = 0; o < 4; o++) {
          if (o !== seat && s.alive[o] && self.isEnemy(seat, o) && self._inCheck(b2, o)) {
            score += 2;
            if (!self._legalMoves(b2, o).length) score += 200;
          }
        }
      }
      // centralisation
      var cx = Math.abs(m.to[0] - 6.5), cy = Math.abs(m.to[1] - 6.5);
      score += (7 - Math.max(cx, cy)) * 0.15;
      if (piece.t === 'k' && !m.castle) score -= 1.5;
      if (piece.t === 'p') score += 0.3;
      score += Math.random() * (level >= 2 ? 0.6 : 6);
      if (score > bestScore) { bestScore = score; best = m; }
    });
    return { from: best.from, to: best.to, promo: best.promo ? 'q' : null };
  };

  root.FourGame = FourGame;
  if (typeof module !== 'undefined' && module.exports) module.exports = FourGame;
})(typeof window !== 'undefined' ? window : globalThis);
