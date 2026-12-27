/*
 * aureon.axrlen — a chess engine written for this project.
 * SPDX-License-Identifier: GPL-2.0-or-later
 *
 * Search: iterative deepening, principal variation search, transposition table,
 * quiescence, null-move pruning, late-move reductions, killer and history ordering.
 * Evaluation: tapered piece-square tables (after Ronald Friederich's PeSTO tables)
 * plus pawn structure, mobility and king pressure.
 *
 * The axrlen reading, mapped onto chess:
 *   three branches  white's case, black's case, and an unbiased observer (material, squares, pawns)
 *   three stages    childhood = opening, adulthood = endgame, teen = the middlegame between
 *   archetype       an animal chosen from the position; it names the mood of the game and, optionally, weighs it
 *   numbers         every term is a number; the verdict is their weighted sum
 *   cause → effect → three moves   the chosen move, the reply, and the line that follows
 *   three paths     golden brown = best, white = second, red = the weakest of the three shown
 */
(function (root) {
  'use strict';

  var P = 1, N = 2, B = 3, R = 4, Q = 5, K = 6, BL = 8;
  var CHARS = '.pnbrqk';
  var START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  var MATE = 30000, MATE_IN = 29000, INF = 32000, MAX_PLY = 96;
  var F_EP = 1, F_CASTLE = 2, F_DOUBLE = 3;
  var KNIGHT = [-33, -31, -18, -14, 14, 18, 31, 33];
  var BISHOP = [-17, -15, 15, 17];
  var ROOK = [-16, -1, 1, 16];
  var KING = [-17, -16, -15, -1, 1, 15, 16, 17];

  /* ---------- evaluation tables (a8 .. h1, White's view) ---------- */
  var MG_VAL = [0, 82, 337, 365, 477, 1025, 0];
  var EG_VAL = [0, 94, 281, 297, 512, 936, 0];
  var PHASE = [0, 0, 1, 1, 2, 4, 0];
  function T(s) { return s.split(',').map(Number); }
  var MG = [null,
    T('0,0,0,0,0,0,0,0,98,134,61,95,68,126,34,-11,-6,7,26,31,65,56,25,-20,-14,13,6,21,23,12,17,-23,-27,-2,-5,12,17,6,10,-25,-26,-4,-4,-10,3,3,33,-12,-35,-1,-20,-23,-15,24,38,-22,0,0,0,0,0,0,0,0'),
    T('-167,-89,-34,-49,61,-97,-15,-107,-73,-41,72,36,23,62,7,-17,-47,60,37,65,84,129,73,44,-9,17,19,53,37,69,18,22,-13,4,16,13,28,19,21,-8,-23,-9,12,10,19,17,25,-16,-29,-53,-12,-3,-1,18,-14,-19,-105,-21,-58,-33,-17,-28,-19,-23'),
    T('-29,4,-82,-37,-25,-42,7,-8,-26,16,-18,-13,30,59,18,-47,-16,37,43,40,35,50,37,-2,-4,5,19,50,37,37,7,-2,-6,13,13,26,34,12,10,4,0,15,15,15,14,27,18,10,4,15,16,0,7,21,33,1,-33,-3,-14,-21,-13,-12,-39,-21'),
    T('32,42,32,51,63,9,31,43,27,32,58,62,80,67,26,44,-5,19,26,36,17,45,61,16,-24,-11,7,26,24,35,-8,-20,-36,-26,-12,-1,9,-7,6,-23,-45,-25,-16,-17,3,0,-5,-33,-44,-16,-20,-9,-1,11,-6,-71,-19,-13,1,17,16,7,-37,-26'),
    T('-28,0,29,12,59,44,43,45,-24,-39,-5,1,-16,57,28,54,-13,-17,7,8,29,56,47,57,-27,-27,-16,-16,-1,17,-2,1,-9,-26,-9,-10,-2,-4,3,-3,-14,2,-11,-2,-5,2,14,5,-35,-8,11,2,8,15,-3,1,-1,-18,-9,10,-15,-25,-31,-50'),
    T('-65,23,16,-15,-56,-34,2,13,29,-1,-20,-7,-8,-4,-38,-29,-9,24,2,-16,-20,6,22,-22,-17,-20,-12,-27,-30,-25,-14,-36,-49,-1,-27,-39,-46,-44,-33,-51,-14,-14,-22,-46,-44,-30,-15,-27,1,7,-8,-64,-43,-16,9,8,-15,36,12,-54,8,-28,24,14')];
  var EG = [null,
    T('0,0,0,0,0,0,0,0,178,173,158,134,147,132,165,187,94,100,85,67,56,53,82,84,32,24,13,5,-2,4,17,17,13,9,-3,-7,-7,-8,3,-1,4,7,-6,1,0,-5,-1,-8,13,8,8,10,13,0,2,-7,0,0,0,0,0,0,0,0'),
    T('-58,-38,-13,-28,-31,-27,-63,-99,-25,-8,-25,-2,-9,-25,-24,-52,-24,-20,10,9,-1,-9,-19,-41,-17,3,22,22,22,11,8,-18,-18,-6,16,25,16,17,4,-18,-23,-3,-1,15,10,-3,-20,-22,-42,-20,-10,-5,-2,-20,-23,-44,-29,-51,-23,-15,-22,-18,-50,-64'),
    T('-14,-21,-11,-8,-7,-9,-17,-24,-8,-4,7,-12,-3,-13,-4,-14,2,-8,0,-1,-2,6,0,4,-3,9,12,9,14,10,3,2,-6,3,13,19,7,10,-3,-9,-12,-3,8,10,13,3,-7,-15,-14,-18,-7,-1,4,-9,-15,-27,-23,-9,-23,-5,-9,-16,-5,-17'),
    T('13,10,18,15,12,12,8,5,11,13,13,11,-3,3,8,3,7,7,7,5,4,-3,-5,-3,4,3,13,1,2,1,-1,2,3,5,8,4,-5,-6,-8,-11,-4,0,-5,-1,-7,-12,-8,-16,-6,-6,0,2,-9,-9,-11,-3,-9,2,3,-1,-5,-13,4,-20'),
    T('-9,22,22,27,27,19,10,20,-17,20,32,41,58,25,30,0,-20,6,9,49,47,35,19,9,3,22,24,45,57,40,57,36,-18,28,19,47,31,34,39,23,-16,-27,15,6,9,17,10,5,-22,-23,-30,-16,-16,-23,-36,-32,-33,-28,-22,-43,-5,-32,-20,-41'),
    T('-74,-35,-18,-18,-11,15,4,-17,-12,17,14,17,17,38,23,11,10,17,23,15,20,45,44,13,-8,22,24,27,26,33,26,3,-18,-4,21,24,27,23,9,-11,-19,-3,11,21,23,16,7,-9,-27,-11,4,13,14,4,-5,-17,-53,-34,-21,-11,-28,-14,-24,-43')];

  /* ---------- zobrist keys (fixed seed so runs are repeatable) ---------- */
  var seed = 0x2545f491;
  function rnd() { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; }
  function keys(n) { var a = new Int32Array(n), i; for (i = 0; i < n; i++) a[i] = rnd(); return a; }
  var Z1 = keys(16 * 128), Z2 = keys(16 * 128), ZC1 = keys(16), ZC2 = keys(16), ZE1 = keys(128), ZE2 = keys(128);
  var ZS1 = rnd(), ZS2 = rnd();

  var CASTLE_MASK = new Int32Array(128).fill(15);
  CASTLE_MASK[0] = 13; CASTLE_MASK[4] = 12; CASTLE_MASK[7] = 14;   // a1 e1 h1
  CASTLE_MASK[112] = 7; CASTLE_MASK[116] = 3; CASTLE_MASK[119] = 11; // a8 e8 h8

  function name(s) { return 'abcdefgh'[s & 7] + ((s >> 4) + 1); }
  function square(t) { return (t.charCodeAt(0) - 97) + 16 * (t.charCodeAt(1) - 49); }
  function uci(m) { return name(m & 127) + name((m >> 7) & 127) + (((m >> 14) & 7) ? CHARS[(m >> 14) & 7] : ''); }

  /* ================= position ================= */
  function Position(fen) {
    this.board = new Int8Array(128);
    this.kings = [0, 0];
    this.stack = [];
    this.load(fen || START);
  }
  Position.prototype.load = function (fen) {
    var parts = String(fen).trim().split(/\s+/), rows = parts[0].split('/'), x, y, i;
    if (rows.length !== 8) throw new Error('bad FEN');
    this.board.fill(0);
    for (y = 7; y >= 0; y--) {
      x = 0;
      for (i = 0; i < rows[7 - y].length; i++) {
        var ch = rows[7 - y][i];
        if (ch >= '1' && ch <= '8') { x += +ch; continue; }
        var t = CHARS.indexOf(ch.toLowerCase());
        if (t < 1 || x > 7) throw new Error('bad FEN');
        var pc = ch === ch.toLowerCase() ? t | BL : t;
        this.board[y * 16 + x] = pc;
        if (t === K) this.kings[pc >> 3] = y * 16 + x;
        x++;
      }
    }
    this.side = parts[1] === 'b' ? 1 : 0;
    var c = parts[2] || '-';
    this.castle = (c.indexOf('K') >= 0 ? 1 : 0) | (c.indexOf('Q') >= 0 ? 2 : 0) | (c.indexOf('k') >= 0 ? 4 : 0) | (c.indexOf('q') >= 0 ? 8 : 0);
    this.ep = parts[3] && parts[3] !== '-' ? square(parts[3]) : -1;
    this.half = parseInt(parts[4], 10) || 0;
    this.stack.length = 0;
    this.hash();
  };
  Position.prototype.hash = function () {
    var a = 0, b = 0, s;
    for (s = 0; s < 120; s++) {
      if (s & 0x88) continue;
      var p = this.board[s];
      if (p) { a ^= Z1[p * 128 + s]; b ^= Z2[p * 128 + s]; }
    }
    a ^= ZC1[this.castle]; b ^= ZC2[this.castle];
    if (this.ep >= 0) { a ^= ZE1[this.ep]; b ^= ZE2[this.ep]; }
    if (this.side) { a ^= ZS1; b ^= ZS2; }
    this.k1 = a; this.k2 = b;
  };

  Position.prototype.attacked = function (s, by) {
    var bd = this.board, col = by << 3, i, t, d, p;
    var back = by ? 16 : -16;
    for (i = -1; i <= 1; i += 2) { t = s + back + i; if (!(t & 0x88) && bd[t] === (P | col)) return true; }
    for (i = 0; i < 8; i++) { t = s + KNIGHT[i]; if (!(t & 0x88) && bd[t] === (N | col)) return true; }
    for (i = 0; i < 8; i++) { t = s + KING[i]; if (!(t & 0x88) && bd[t] === (K | col)) return true; }
    for (i = 0; i < 4; i++) {
      d = BISHOP[i];
      for (t = s + d; !(t & 0x88); t += d) { p = bd[t]; if (!p) continue; if (p === (B | col) || p === (Q | col)) return true; break; }
      d = ROOK[i];
      for (t = s + d; !(t & 0x88); t += d) { p = bd[t]; if (!p) continue; if (p === (R | col) || p === (Q | col)) return true; break; }
    }
    return false;
  };
  Position.prototype.inCheck = function () { return this.attacked(this.kings[this.side], this.side ^ 1); };

  // Pseudo-legal moves. With capturesOnly, just captures and queen promotions.
  Position.prototype.generate = function (capturesOnly) {
    var out = [], bd = this.board, side = this.side, s, i, t, d, p, type;
    function add(from, to, promo, flag) { out.push(from | (to << 7) | (promo << 14) | (flag << 17)); }
    for (s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      p = bd[s];
      if (!p || (p >> 3) !== side) continue;
      type = p & 7;
      if (type === P) {
        var up = side ? -16 : 16, last = side ? 0 : 7, first = side ? 6 : 1;
        t = s + up;
        if (!(t & 0x88) && !bd[t]) {
          if ((t >> 4) === last) { add(s, t, Q, 0); if (!capturesOnly) { add(s, t, R, 0); add(s, t, B, 0); add(s, t, N, 0); } }
          else if (!capturesOnly) {
            add(s, t, 0, 0);
            if ((s >> 4) === first && !bd[t + up]) add(s, t + up, 0, F_DOUBLE);
          }
        }
        for (i = -1; i <= 1; i += 2) {
          t = s + up + i;
          if (t & 0x88) continue;
          if (bd[t] && (bd[t] >> 3) !== side) {
            if ((t >> 4) === last) { add(s, t, Q, 0); if (!capturesOnly) { add(s, t, R, 0); add(s, t, B, 0); add(s, t, N, 0); } }
            else add(s, t, 0, 0);
          } else if (t === this.ep) add(s, t, 0, F_EP);
        }
        continue;
      }
      if (type === N || type === K) {
        var steps = type === N ? KNIGHT : KING;
        for (i = 0; i < 8; i++) {
          t = s + steps[i];
          if (t & 0x88) continue;
          if (!bd[t]) { if (!capturesOnly) add(s, t, 0, 0); }
          else if ((bd[t] >> 3) !== side) add(s, t, 0, 0);
        }
      } else {
        var dirs = type === B ? BISHOP : type === R ? ROOK : KING;
        for (i = 0; i < dirs.length; i++) {
          d = dirs[i];
          for (t = s + d; !(t & 0x88); t += d) {
            if (!bd[t]) { if (!capturesOnly) add(s, t, 0, 0); continue; }
            if ((bd[t] >> 3) !== side) add(s, t, 0, 0);
            break;
          }
        }
      }
    }
    if (!capturesOnly) this.castles(out);
    return out;
  };
  Position.prototype.castles = function (out) {
    var side = this.side, bd = this.board, base = side ? 112 : 0, col = side << 3, them = side ^ 1;
    var rights = side ? this.castle >> 2 : this.castle & 3;
    if (!rights || bd[base + 4] !== (K | col) || this.attacked(base + 4, them)) return;
    if ((rights & 1) && bd[base + 7] === (R | col) && !bd[base + 5] && !bd[base + 6] &&
      !this.attacked(base + 5, them) && !this.attacked(base + 6, them)) out.push((base + 4) | ((base + 6) << 7) | (F_CASTLE << 17));
    if ((rights & 2) && bd[base] === (R | col) && !bd[base + 1] && !bd[base + 2] && !bd[base + 3] &&
      !this.attacked(base + 3, them) && !this.attacked(base + 2, them)) out.push((base + 4) | ((base + 2) << 7) | (F_CASTLE << 17));
  };

  // Play a move. Returns false (and leaves the position unchanged) if it exposes the king.
  Position.prototype.make = function (m) {
    var from = m & 127, to = (m >> 7) & 127, promo = (m >> 14) & 7, flag = (m >> 17) & 7;
    var bd = this.board, p = bd[from], side = this.side, cap = bd[to], capSq = to;
    if (flag === F_EP) { capSq = to + (side ? 16 : -16); cap = bd[capSq]; }
    this.stack.push({ m: m, cap: cap, capSq: capSq, castle: this.castle, ep: this.ep, half: this.half, k1: this.k1, k2: this.k2 });
    var a = this.k1, b = this.k2;
    if (this.ep >= 0) { a ^= ZE1[this.ep]; b ^= ZE2[this.ep]; }
    if (cap) { bd[capSq] = 0; a ^= Z1[cap * 128 + capSq]; b ^= Z2[cap * 128 + capSq]; }
    var np = promo ? promo | (side << 3) : p;
    bd[from] = 0; bd[to] = np;
    a ^= Z1[p * 128 + from] ^ Z1[np * 128 + to]; b ^= Z2[p * 128 + from] ^ Z2[np * 128 + to];
    if ((p & 7) === K) this.kings[side] = to;
    if (flag === F_CASTLE) {
      var rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1, rook = bd[rf];
      bd[rf] = 0; bd[rt] = rook;
      a ^= Z1[rook * 128 + rf] ^ Z1[rook * 128 + rt]; b ^= Z2[rook * 128 + rf] ^ Z2[rook * 128 + rt];
    }
    a ^= ZC1[this.castle]; b ^= ZC2[this.castle];
    this.castle &= CASTLE_MASK[from] & CASTLE_MASK[to];
    a ^= ZC1[this.castle]; b ^= ZC2[this.castle];
    this.ep = -1;
    if (flag === F_DOUBLE) {
      // only record en passant when an enemy pawn can actually use it
      var foe = P | ((side ^ 1) << 3);
      if ((!((to - 1) & 0x88) && bd[to - 1] === foe) || (!((to + 1) & 0x88) && bd[to + 1] === foe)) {
        this.ep = (from + to) >> 1; a ^= ZE1[this.ep]; b ^= ZE2[this.ep];
      }
    }
    this.half = (cap || (p & 7) === P) ? 0 : this.half + 1;
    this.side = side ^ 1;
    this.k1 = a ^ ZS1; this.k2 = b ^ ZS2;
    if (this.attacked(this.kings[side], this.side)) { this.unmake(); return false; }
    return true;
  };
  Position.prototype.unmake = function () {
    var u = this.stack.pop(), m = u.m, from = m & 127, to = (m >> 7) & 127, flag = (m >> 17) & 7;
    var bd = this.board;
    this.side ^= 1;
    var p = bd[to];
    if ((m >> 14) & 7) p = P | (this.side << 3);
    bd[from] = p; bd[to] = 0;
    if (u.cap) bd[u.capSq] = u.cap;
    if ((p & 7) === K) this.kings[this.side] = from;
    if (flag === F_CASTLE) {
      var rf = to > from ? from + 3 : from - 4, rt = to > from ? from + 1 : from - 1;
      bd[rf] = bd[rt]; bd[rt] = 0;
    }
    this.castle = u.castle; this.ep = u.ep; this.half = u.half; this.k1 = u.k1; this.k2 = u.k2;
  };
  Position.prototype.makeNull = function () {
    this.stack.push({ m: 0, ep: this.ep, half: this.half, k1: this.k1, k2: this.k2 });
    if (this.ep >= 0) { this.k1 ^= ZE1[this.ep]; this.k2 ^= ZE2[this.ep]; this.ep = -1; }
    this.side ^= 1; this.half = 0; this.k1 ^= ZS1; this.k2 ^= ZS2;
  };
  Position.prototype.unmakeNull = function () {
    var u = this.stack.pop();
    this.side ^= 1; this.ep = u.ep; this.half = u.half; this.k1 = u.k1; this.k2 = u.k2;
  };
  Position.prototype.repeated = function () {
    var n = this.stack.length, lim = Math.max(0, n - this.half), i;
    for (i = n - 2; i >= lim; i -= 2) if (this.stack[i].k1 === this.k1 && this.stack[i].k2 === this.k2) return true;
    return false;
  };
  Position.prototype.legalMoves = function () {
    var self = this;
    return this.generate(false).filter(function (m) { if (!self.make(m)) return false; self.unmake(); return true; });
  };
  Position.prototype.parse = function (text) {
    var list = this.legalMoves(), i;
    for (i = 0; i < list.length; i++) if (uci(list[i]) === text) return list[i];
    return 0;
  };
  Position.prototype.perft = function (depth) {
    if (!depth) return 1;
    var list = this.generate(false), n = 0, i;
    for (i = 0; i < list.length; i++) if (this.make(list[i])) { n += this.perft(depth - 1); this.unmake(); }
    return n;
  };

  /* ================= evaluation ================= */
  var NEUTRAL = { name: 'owl', trait: 'watches, weighs, favours nothing', mob: 1, attack: 1, safety: 1, passed: 1 };
  var ARCHETYPES = {
    owl: NEUTRAL,
    hawk: { name: 'hawk', trait: 'strikes at an exposed king', mob: 1.05, attack: 1.3, safety: 0.95, passed: 1 },
    wolf: { name: 'wolf', trait: 'ahead in material, closes the hunt', mob: 1.05, attack: 1, safety: 1.1, passed: 1.15 },
    tortoise: { name: 'tortoise', trait: 'under pressure, keeps the shell closed', mob: 0.95, attack: 0.85, safety: 1.35, passed: 1 },
    ox: { name: 'ox', trait: 'endgame, pushes passed pawns', mob: 1, attack: 0.8, safety: 0.8, passed: 1.3 }
  };
  var PASSED_MG = [0, 5, 10, 15, 30, 55, 90, 0];
  var PASSED_EG = [0, 15, 20, 35, 60, 100, 160, 0];
  var ATTACK_UNIT = [0, 0, 2, 2, 3, 5, 0];

  // Returns the three branches: white's case, black's case and the observer (White's view).
  function branches(pos, w) {
    var bd = pos.board, mg = [0, 0], eg = [0, 0], press = [0, 0], shield = [0, 0];
    var obsMg = 0, obsEg = 0, phase = 0, material = [0, 0], mobility = [0, 0];
    var pawns = [[0, 0, 0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0, 0, 0]], bishops = [0, 0];
    var attackers = [0, 0], units = [0, 0], s, i, t, d, p, c, type, sign, idx;

    for (s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      if ((bd[s] & 7) === P) pawns[bd[s] >> 3][s & 7]++;
    }
    for (s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      p = bd[s];
      if (!p) continue;
      type = p & 7; c = p >> 3; sign = c ? -1 : 1;
      var f = s & 7, r = s >> 4;
      idx = c ? r * 8 + f : (7 - r) * 8 + f;
      obsMg += sign * (MG_VAL[type] + MG[type][idx]);
      obsEg += sign * (EG_VAL[type] + EG[type][idx]);
      phase += PHASE[type];
      if (type !== K) material[c] += MG_VAL[type];

      if (type === P) {
        if (pawns[c][f] > 1) { obsMg -= sign * 6; obsEg -= sign * 12; }
        if (!(f > 0 && pawns[c][f - 1]) && !(f < 7 && pawns[c][f + 1])) { obsMg -= sign * 10; obsEg -= sign * 12; }
        var step = c ? -16 : 16, passed = true;
        for (t = s + step; !(t & 0x88) && passed; t += step) {
          if (bd[t] === (P | ((c ^ 1) << 3))) passed = false;
          if (!((t - 1) & 0x88) && bd[t - 1] === (P | ((c ^ 1) << 3))) passed = false;
          if (!((t + 1) & 0x88) && bd[t + 1] === (P | ((c ^ 1) << 3))) passed = false;
        }
        if (passed) { var rel = c ? 7 - r : r; mg[c] += PASSED_MG[rel] * w.passed; eg[c] += PASSED_EG[rel] * w.passed; }
        continue;
      }
      if (type === K) {
        var fwd = c ? -16 : 16;
        for (i = -1; i <= 1; i++) { t = s + fwd + i; if (!(t & 0x88) && bd[t] === (P | (c << 3))) shield[c]++; }
        continue;
      }
      if (type === B) bishops[c]++;
      if (type === R && !pawns[c][f]) {
        var open = !pawns[c ^ 1][f];
        mg[c] += open ? 25 : 12; eg[c] += open ? 10 : 5;
      }
      // mobility and pressure around the enemy king
      var foeKing = pos.kings[c ^ 1], kf = foeKing & 7, kr = foeKing >> 4, count = 0, hits = 0;
      var dirs = type === N ? KNIGHT : type === B ? BISHOP : type === R ? ROOK : KING;
      for (i = 0; i < dirs.length; i++) {
        d = dirs[i];
        for (t = s + d; !(t & 0x88); t += d) {
          var q = bd[t];
          if (!q || (q >> 3) !== c) {
            count++;
            if (Math.abs((t & 7) - kf) <= 1 && Math.abs((t >> 4) - kr) <= 1) hits++;
          }
          if (q || type === N) break;
        }
      }
      mobility[c] += count;
      var base = type === N ? 4 : type === B ? 6 : type === R ? 7 : 13;
      var mw = type === N || type === B ? 4 : type === R ? 3 : 1;
      mg[c] += (count - base) * mw * w.mob;
      eg[c] += (count - base) * (type === R ? 4 : mw) * w.mob;
      if (hits) { attackers[c]++; units[c] += ATTACK_UNIT[type] * hits; }
    }
    for (c = 0; c < 2; c++) {
      if (bishops[c] > 1) { mg[c] += 25; eg[c] += 45; }
      if (attackers[c] > 1) press[c] = Math.min(400, units[c] * units[c] / 2) * w.attack;
      mg[c] += press[c] + shield[c] * 11 * w.safety;
    }
    return { obsMg: obsMg, obsEg: obsEg, mg: mg, eg: eg, phase: Math.min(24, phase), press: press, material: material, mobility: mobility, shield: shield };
  }
  function blend(mg, eg, phase) { return (mg * phase + eg * (24 - phase)) / 24; }

  // Score from the side to move, in centipawns.
  function evaluate(pos, w) {
    var b = branches(pos, w);
    var score = blend(b.obsMg + b.mg[0] - b.mg[1], b.obsEg + b.eg[0] - b.eg[1], b.phase);
    return Math.round(pos.side ? -score : score) + 12;
  }

  function stageOf(phase, ply) {
    if (phase <= 10) return 'adulthood';
    return ply < 20 && phase >= 20 ? 'childhood' : 'teen';
  }

  // Choose the animal for this position. It stays fixed for the whole search.
  function chooseArchetype(pos) {
    var b = branches(pos, NEUTRAL), us = pos.side, them = us ^ 1;
    var lead = b.material[us] - b.material[them];
    if (b.phase <= 10) return lead >= 200 ? ARCHETYPES.wolf : ARCHETYPES.ox;
    if (b.press[them] > b.press[us] + 20 || lead <= -250) return ARCHETYPES.tortoise;
    if (b.press[us] > b.press[them] + 20) return ARCHETYPES.hawk;
    if (lead >= 250) return ARCHETYPES.wolf;
    return ARCHETYPES.owl;
  }

  /* ================= search ================= */
  function Engine(options) {
    options = options || {};
    var bits = options.ttBits || 19;
    this.size = 1 << bits; this.mask = this.size - 1;
    this.ttKey = new Int32Array(this.size);
    this.ttMove = new Int32Array(this.size);
    this.ttScore = new Int32Array(this.size);
    this.ttMeta = new Int32Array(this.size); // depth << 2 | flag
    // weighting by archetype tested weaker (see AXRLEN.md), so it is off unless asked for
    this.useArchetype = options.archetype === true;
    this.history = new Int32Array(16 * 128);
    this.killers = [];
  }
  Engine.prototype.reset = function () {
    this.ttKey.fill(0); this.ttMove.fill(0); this.ttScore.fill(0); this.ttMeta.fill(0); this.history.fill(0);
  };
  Engine.prototype.check = function () {
    if ((++this.nodes & 2047) === 0 && (Date.now() > this.deadline || this.nodes > this.nodeLimit)) this.stop = true;
  };
  Engine.prototype.order = function (moves, ttm, ply) {
    var bd = this.pos.board, k = this.killers[ply] || [0, 0], self = this;
    var scores = moves.map(function (m) {
      var to = (m >> 7) & 127, mover = bd[m & 127], cap = bd[to] & 7;
      if (((m >> 17) & 7) === F_EP) cap = P;
      if (m === ttm) return 1e9;
      if (cap) return 1e7 + cap * 100 - (mover & 7);
      if ((m >> 14) & 7) return 9e6 + ((m >> 14) & 7);
      if (m === k[0]) return 8e6;
      if (m === k[1]) return 7e6;
      return self.history[mover * 128 + to];
    });
    var idx = moves.map(function (_, i) { return i; }).sort(function (a, b) { return scores[b] - scores[a]; });
    return idx.map(function (i) { return moves[i]; });
  };
  Engine.prototype.quiesce = function (alpha, beta, ply) {
    this.check();
    if (this.stop) return 0;
    var pos = this.pos, checked = pos.inCheck(), stand = 0, best = -INF, i, legal = 0;
    if (!checked) {
      stand = best = evaluate(pos, this.weights);
      if (stand >= beta || ply >= MAX_PLY) return stand;
      if (stand > alpha) alpha = stand;
    } else if (ply >= MAX_PLY) return evaluate(pos, this.weights);
    var moves = this.order(pos.generate(!checked), 0, ply);
    for (i = 0; i < moves.length; i++) {
      var m = moves[i], cap = pos.board[(m >> 7) & 127] & 7;
      // delta pruning: this capture cannot lift the score back to alpha
      if (!checked && cap && !((m >> 14) & 7) && stand + EG_VAL[cap] + 200 < alpha) continue;
      if (!pos.make(m)) continue;
      legal++;
      var s = -this.quiesce(-beta, -alpha, ply + 1);
      pos.unmake();
      if (this.stop) return 0;
      if (s > best) best = s;
      if (s > alpha) { alpha = s; if (s >= beta) break; }
    }
    if (checked && !legal) return -MATE + ply;
    return best;
  };
  Engine.prototype.search = function (depth, alpha, beta, ply, allowNull) {
    var pos = this.pos;
    if (ply > 0 && (pos.half >= 100 || pos.repeated())) return 0;
    var checked = pos.inCheck();
    if (checked && ply < MAX_PLY / 2) depth++;
    if (depth <= 0 || ply >= MAX_PLY) return this.quiesce(alpha, beta, ply);
    this.check();
    if (this.stop) return 0;

    var slot = pos.k1 & this.mask, ttm = 0, pv = beta - alpha > 1;
    if (this.ttKey[slot] === pos.k2) {
      ttm = this.ttMove[slot];
      var meta = this.ttMeta[slot], flag = meta & 3, ts = this.ttScore[slot];
      if (ts > MATE_IN) ts -= ply; else if (ts < -MATE_IN) ts += ply;
      if (!pv && ply > 0 && (meta >> 2) >= depth &&
        (flag === 0 || (flag === 1 && ts >= beta) || (flag === 2 && ts <= alpha))) return ts;
    }
    var stat = checked ? 0 : evaluate(pos, this.weights);
    if (!pv && !checked && Math.abs(beta) < MATE_IN) {
      // already far above beta near the leaves
      if (depth <= 6 && stat - 90 * depth >= beta) return stat;
      // hand the opponent a free move; if we still hold beta, cut
      if (allowNull && depth >= 3 && stat >= beta && this.hasPieces()) {
        pos.makeNull();
        var ns = -this.search(depth - 3 - (depth / 5 | 0), -beta, -beta + 1, ply + 1, false);
        pos.unmakeNull();
        if (this.stop) return 0;
        if (ns >= beta) return ns >= MATE_IN ? beta : ns;
      }
    }
    var moves = this.order(pos.generate(false), ttm, ply);
    var best = -INF, bestMove = 0, legal = 0, quiets = [], orig = alpha, i;
    for (i = 0; i < moves.length; i++) {
      var m = moves[i];
      var quiet = !pos.board[(m >> 7) & 127] && !((m >> 14) & 7) && ((m >> 17) & 7) !== F_EP;
      if (!pos.make(m)) continue;
      legal++;
      var gives = pos.inCheck();
      if (ply > 0 && quiet && !gives && !checked && !pv && best > -MATE_IN) {
        if ((depth <= 3 && legal > 4 + depth * depth * 2) || (depth <= 3 && stat + 120 * depth <= alpha)) { pos.unmake(); continue; }
      }
      var s;
      if (legal === 1) s = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      else {
        var red = 0;
        if (depth >= 3 && quiet && !checked && !gives && legal > 3) {
          red = 1 + (legal > 8 ? 1 : 0) + (depth > 6 && legal > 16 ? 1 : 0) - (pv ? 1 : 0);
          red = Math.max(0, Math.min(red, depth - 2));
        }
        s = -this.search(depth - 1 - red, -alpha - 1, -alpha, ply + 1, true);
        if (s > alpha && red) s = -this.search(depth - 1, -alpha - 1, -alpha, ply + 1, true);
        if (s > alpha && s < beta) s = -this.search(depth - 1, -beta, -alpha, ply + 1, true);
      }
      pos.unmake();
      if (this.stop) return 0;
      if (quiet) quiets.push(m);
      if (s > best) { best = s; bestMove = m; if (ply === 0) this.rootMove = m; }
      if (s > alpha) {
        alpha = s;
        if (s >= beta) {
          if (quiet) {
            var k = this.killers[ply] || (this.killers[ply] = [0, 0]);
            if (k[0] !== m) { k[1] = k[0]; k[0] = m; }
            var h = pos.board[m & 127] * 128 + ((m >> 7) & 127);
            this.history[h] = Math.min(6e6, this.history[h] + depth * depth);
          }
          break;
        }
      }
    }
    if (!legal) return checked ? -MATE + ply : 0;
    var store = best;
    if (store > MATE_IN) store += ply; else if (store < -MATE_IN) store -= ply;
    this.ttKey[slot] = pos.k2;
    this.ttMove[slot] = bestMove;
    this.ttScore[slot] = store;
    this.ttMeta[slot] = (depth << 2) | (best >= beta ? 1 : best > orig ? 0 : 2);
    return best;
  };
  Engine.prototype.hasPieces = function () {
    var bd = this.pos.board, s, side = this.pos.side;
    for (s = 0; s < 120; s++) {
      if (s & 0x88) { s += 7; continue; }
      var p = bd[s];
      if (p && (p >> 3) === side && (p & 7) > P && (p & 7) < K) return true;
    }
    return false;
  };
  // The expected line, read back out of the table.
  Engine.prototype.line = function (first, max) {
    var pos = this.pos, out = [], m = first;
    while (m && out.length < max) {
      if (pos.generate(false).indexOf(m) < 0 || !pos.make(m)) break;
      out.push(uci(m));
      var slot = pos.k1 & this.mask;
      m = this.ttKey[slot] === pos.k2 ? this.ttMove[slot] : 0;
    }
    for (var i = 0; i < out.length; i++) pos.unmake();
    return out;
  };

  /*
   * opts: { fen, moves: ['e2e4', ...], timeMs, depth, nodes, paths: true }
   * or { clockMs, incMs } instead of timeMs, and it budgets the move itself.
   * Returns { move, score, depth, nodes, pv, reading, paths } or null if no legal move.
   */
  Engine.prototype.think = function (opts) {
    opts = opts || {};
    var pos = this.pos = new Position(opts.fen || START);
    (opts.moves || []).forEach(function (t) {
      var m = pos.parse(t);
      if (!m) throw new Error('illegal move in history: ' + t);
      pos.make(m);
    });
    var legal = pos.legalMoves();
    if (!legal.length) return null;
    var arch = chooseArchetype(pos);
    this.weights = this.useArchetype ? arch : NEUTRAL;
    this.reset();
    this.killers = [];
    this.nodes = 0;
    this.stop = false;
    var started = Date.now(), time = opts.timeMs || 1000, soft = 0, steady = 0, last = 0;
    this.deadline = started + time;
    if (opts.clockMs != null) {
      // a thirtieth of what is left plus most of the increment, never near the whole clock
      soft = Math.max(20, Math.min(opts.clockMs / 8, opts.clockMs / 30 + (opts.incMs || 0) * 0.7));
      time = soft;
      this.deadline = started + Math.max(20, Math.min(opts.clockMs / 5, soft * 3));
    }
    this.nodeLimit = opts.nodes || Infinity;

    var best = legal[0], score = 0, reached = 0, d;
    for (d = 1; d <= (opts.depth || 64); d++) {
      var window = 35, lo = d > 4 ? score - window : -INF, hi = d > 4 ? score + window : INF, s;
      for (;;) {
        this.rootMove = 0;
        s = this.search(d, lo, hi, 0, false);
        if (this.stop) break;
        if (s <= lo) lo = window > 500 ? -INF : s - (window *= 3);
        else if (s >= hi) hi = window > 500 ? INF : s + (window *= 3);
        else break;
      }
      // a partly searched iteration still counts if it found a better move above the window floor
      if (this.stop) { if (this.rootMove && d > 1 && lo === -INF) best = this.rootMove; break; }
      var drop = d > 1 ? score - s : 0;
      score = s; reached = d;
      if (this.rootMove) best = this.rootMove;
      if (legal.length === 1 || Math.abs(score) > MATE_IN) break;
      steady = best === last ? steady + 1 : 0;
      last = best;
      // spend longer when the choice is still changing or the score has fallen, less when settled
      var want = !soft ? 1 : drop > 30 ? 1.8 : steady === 0 ? 1.4 : steady >= 4 ? 0.5 : 1;
      if (!opts.depth && !opts.nodes && Date.now() - started > time * want * 0.55) break;
    }
    var seen = null;
    if (opts.foresee) {
      seen = profile(opts.fen, opts.moves)(pos.side ^ 1);
      var f = this.foresee(legal, best, score, reached, seen, Math.max(40, time * 0.3));
      best = f.move;
    }
    var pv = this.line(best, 3);
    var result = { move: uci(best), score: score, depth: reached, nodes: this.nodes, pv: pv, ms: Date.now() - started };
    result.reading = this.reading(arch, score, pv);
    if (seen) result.opponent = seen;
    if (opts.paths) result.paths = this.paths(legal, best, score, Math.max(1, Math.min(reached - 2, 5)), Math.max(60, time * 0.25));
    return result;
  };

  /*
   * axrlen v1/v2: take the data (the opponent's moves so far), organise it into an
   * archetype, read its stage, and use that to predict its next move. The habits
   * are how much more often it captured, checked, advanced or retreated than a
   * random legal move would have.
   */
  var HABITS = ['capture', 'check', 'advance', 'retreat'];
  function habits(pos, m) {
    var from = m & 127, to = (m >> 7) & 127, dir = (to >> 4) - (from >> 4);
    if (pos.side) dir = -dir;
    var capture = pos.board[to] || ((m >> 17) & 7) === F_EP ? 1 : 0, check = 0;
    if (pos.make(m)) { check = pos.inCheck() ? 1 : 0; pos.unmake(); }
    return [capture, check, dir > 0 ? 1 : 0, dir < 0 ? 1 : 0];
  }
  function profile(fen, moves) {
    var pos = new Position(fen || START), list = moves || [], sides = [], i, j;
    var replay = new Position(fen || START);
    list.forEach(function (t) { sides.push(replay.side); replay.make(replay.parse(t)); });
    var them = replay.side ^ 1; // the side that is not to move after these moves
    return function (side) {
      pos = new Position(fen || START);
      var seen = [0, 0, 0, 0], usual = [0, 0, 0, 0], n = 0;
      list.forEach(function (t, at) {
        var m = pos.parse(t);
        if (sides[at] === side) {
          var legal = pos.legalMoves(), mine = habits(pos, m);
          for (i = 0; i < legal.length; i++) {
            var h = habits(pos, legal[i]);
            for (j = 0; j < 4; j++) usual[j] += h[j] / legal.length;
          }
          for (j = 0; j < 4; j++) seen[j] += mine[j];
          n++;
        }
        pos.make(m);
      });
      var bias = seen.map(function (v, k) { return n ? (v - usual[k]) / n : 0; });
      var name = 'owl';
      if (bias[0] + bias[1] > 0.12) name = 'hawk';
      else if (bias[3] > 0.08) name = 'tortoise';
      else if (bias[2] > 0.08) name = 'wolf';
      var phase = branches(pos, NEUTRAL).phase;
      if (name === 'owl' && phase <= 10) name = 'ox';
      return { archetype: name, stage: stageOf(phase, list.length), moves: n, bias: bias, trust: n / (n + 8) };
    };
  }
  var HABIT_PULL = 60; // centipawns of weight a fully expressed habit adds to a reply

  // Every legal move of the current position searched to `depth`; returns null if out of time.
  Engine.prototype.scoreAll = function (legal, depth, ply) {
    var pos = this.pos, row = [], i;
    for (i = 0; i < legal.length; i++) {
      pos.make(legal[i]);
      var s = -this.search(depth - 1, -INF, INF, ply + 1, true);
      pos.unmake();
      if (this.stop) return null;
      row.push({ move: uci(legal[i]), m: legal[i], score: s });
    }
    return row;
  };

  // Lean the weights of `row` (moves of the side to move) toward that side's habits.
  Engine.prototype.lean = function (row, prof) {
    var pos = this.pos;
    return weigh(row.map(function (e) {
      var h = habits(pos, e.m), extra = 0;
      for (var j = 0; j < 4; j++) extra += prof.bias[j] * h[j];
      return { move: e.move, score: e.score, lean: e.score + extra * HABIT_PULL * prof.trust };
    }), PREDICT_T);
  };

  /*
   * Among moves as good as the best (within MARGIN, checked at nearly full depth),
   * pick the one whose predicted replies leave us best off on average: cause, the
   * likely effect, then what follows.
   */
  var MARGIN = 15;
  Engine.prototype.foresee = function (legal, best, score, depth, prof, budget) {
    var pos = this.pos, self = this;
    var none = { move: best, changed: false };
    if (depth < 4 || legal.length < 2 || Math.abs(score) > MATE_IN) return none;
    this.stop = false; this.nodes = 0; this.nodeLimit = Infinity; this.deadline = Date.now() + budget;
    var near = [best], i;
    for (i = 0; i < legal.length && near.length < 4; i++) {
      if (legal[i] === best) continue;
      pos.make(legal[i]);
      var s = -this.search(depth - 2, -(score - MARGIN), -(score - MARGIN - 1), 1, true);
      pos.unmake();
      if (this.stop) return none;
      if (s >= score - MARGIN) near.push(legal[i]);
    }
    if (near.length < 2) return none;
    var pick = best, top = -INF;
    for (i = 0; i < near.length; i++) {
      pos.make(near[i]);
      var replies = pos.legalMoves(), ev = null;
      var row = replies.length ? self.scoreAll(replies, Math.max(1, depth - 4), 1) : null;
      if (row) {
        var odds = self.lean(row, prof), by = {};
        row.forEach(function (e) { by[e.move] = e.score; });
        ev = odds.reduce(function (t, o) { return t - o.p * by[o.move]; }, 0);
      }
      pos.unmake();
      if (this.stop) return none;
      if (ev !== null && ev > top) { top = ev; pick = near[i]; }
    }
    return { move: pick, changed: pick !== best };
  };

  /*
   * How likely each reply of the side to move is, as axrlen reads it: every legal
   * move is searched to the same depth and the scores are turned into weights.
   * These are axrlen's estimates, not anything the opponent reports.
   * opts: { fen, moves, timeMs, depth } -> { depth, moves: [{ move, score, p }] }
   */
  Engine.prototype.predict = function (opts) {
    opts = opts || {};
    var pos = this.pos = new Position(opts.fen || START);
    (opts.moves || []).forEach(function (t) {
      var m = pos.parse(t);
      if (!m) throw new Error('illegal move in history: ' + t);
      pos.make(m);
    });
    var legal = pos.legalMoves();
    if (!legal.length) return null;
    this.weights = NEUTRAL;
    this.reset();
    this.killers = [];
    this.nodes = 0;
    this.stop = false;
    this.nodeLimit = Infinity;
    this.deadline = Date.now() + (opts.timeMs || 400);
    var done = null, reached = 0, d, i;
    for (d = 1; d <= (opts.depth || 6) && !this.stop; d++) {
      // only a depth at which every move was searched is comparable
      var row = this.scoreAll(legal, d, 0);
      if (row) { done = row; reached = d; }
    }
    if (!done) done = legal.map(function (m) { return { move: uci(m), m: m, score: 0 }; });
    if (!opts.profile) return { depth: reached, moves: weigh(done, PREDICT_T) };
    var seen = profile(opts.fen, opts.moves)(pos.side);
    return { depth: reached, moves: this.lean(done, seen), opponent: seen };
  };

  function weigh(row, t) {
    var top = -Infinity, sum = 0;
    function val(e) { return e.lean === undefined ? e.score : e.lean; }
    row.forEach(function (e) { top = Math.max(top, val(e)); });
    var out = row.map(function (e) {
      var w = Math.exp((val(e) - top) / t);
      sum += w;
      return { move: e.move, score: e.score, w: w };
    });
    return out.map(function (e) { return { move: e.move, score: e.score, p: e.w / sum }; })
      .sort(function (a, b) { return b.p - a.p; });
  }

  // Golden brown, white and red: the chosen move and the next two candidates.
  Engine.prototype.paths = function (legal, best, score, depth, budget) {
    var pos = this.pos, others = [], i;
    this.stop = false; this.nodes = 0; this.nodeLimit = Infinity; this.deadline = Date.now() + budget;
    for (i = 0; i < legal.length; i++) {
      if (legal[i] === best) continue;
      pos.make(legal[i]);
      var s = -this.search(depth - 1, -INF, INF, 1, true);
      pos.unmake();
      if (this.stop) break;
      others.push({ m: legal[i], s: s });
    }
    others.sort(function (a, b) { return b.s - a.s; });
    var list = [{ m: best, s: score }].concat(others.slice(0, 2)), colors = ['golden brown', 'white', 'red'], self = this;
    return list.map(function (e, n) { return { color: colors[n], move: uci(e.m), score: e.s, line: self.line(e.m, 3) }; });
  };

  Engine.prototype.reading = function (arch, score, pv) {
    var pos = this.pos, b = branches(pos, arch), ply = pos.stack.length;
    var whiteView = pos.side ? -score : score;
    var verdict = Math.abs(score) > MATE_IN ? (whiteView > 0 ? 'white has a forced mate' : 'black has a forced mate')
      : whiteView > 150 ? 'white is clearly better' : whiteView > 50 ? 'white is a little better'
        : whiteView < -150 ? 'black is clearly better' : whiteView < -50 ? 'black is a little better' : 'balanced';
    function side(c) {
      return { material: Math.round(b.material[c] / 100), mobility: b.mobility[c], pressure: Math.round(b.press[c]), shield: b.shield[c] };
    }
    return {
      stage: stageOf(b.phase, ply),
      archetype: arch.name,
      trait: arch.trait,
      white: side(0),
      black: side(1),
      observer: Math.round(blend(b.obsMg, b.obsEg, b.phase)),
      verdict: verdict,
      cause: pv[0] || null,
      effect: pv[1] || null,
      third: pv[2] || null
    };
  };

  var PREDICT_T = 55; // centipawns; between the best fits against Stockfish 2000 (75) and full (35), see tools/calibrate.js

  var api = { weigh: weigh, Engine: Engine, Position: Position, evaluate: evaluate, uci: uci, ARCHETYPES: ARCHETYPES, START: START, MATE_IN: MATE_IN };
  root.AureonAxrlen = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
