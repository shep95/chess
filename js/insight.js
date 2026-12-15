/*
 * Aurum Chess — game insight: "Story of the game" recaps and fog-of-war vision.
 * Pure functions, no DOM, so they can be tested in Node.
 */
(function (root) {
  'use strict';

  var NAMES = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  var VAL = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };

  function pick(arr, seed) { return arr[Math.abs(seed) % arr.length]; }

  /*
   * opts: {
   *   kind: 'classic' | 'four', mode: 'classic'|'ffa'|'teams',
   *   history: [{seat, san, captured:{t,o,dead}, check, events:[{type,seat}], meta, reason}],
   *   names: [..], result: {winners, draw, reason}, scores: [..] (ffa)
   * }
   * Returns an array of sentences.
   */
  function story(opts) {
    var h = opts.history || [], names = opts.names, four = opts.kind === 'four';
    var seed = h.length * 7 + (names.join('').length);
    var lines = [];
    var plies = h.filter(function (r) { return !r.meta; }).length;

    // when did ply i happen, in human words
    var roundOf = [], round = 0, prev = 99;
    h.forEach(function (r, i) {
      if (four) { if (r.seat <= prev) round++; prev = r.seat; roundOf[i] = round; }
      else roundOf[i] = Math.floor(i / 2) + 1;
    });
    function when(i) { return (four ? 'round ' : 'move ') + roundOf[i]; }
    var len = four ? round : Math.ceil(plies / 2);

    // Opening line
    var vibe = len < 15 ? pick(['a lightning-fast', 'a brisk', 'a short, sharp'], seed)
      : len < 40 ? pick(['a hard-fought', 'a tense', 'a spirited'], seed)
      : pick(['a marathon', 'an epic', 'a long, grinding'], seed);
    var who = names.length === 2 ? names[0] + ' and ' + names[1]
      : names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
    var modeName = opts.mode === 'ffa' ? 'four-player chess' : opts.mode === 'teams' ? 'team chess' : 'chess';
    lines.push(who + ' sat down for ' + vibe + ' game of ' + modeName + ': ' + len + (four ? ' round' : ' move') + (len === 1 ? '.' : 's.'));

    // First blood
    var first = -1;
    h.forEach(function (r, i) { if (first < 0 && r.captured && !r.captured.dead) first = i; });
    if (first >= 0) {
      var r0 = h[first];
      var vic = (four ? names[r0.captured.o] + '\'s ' : 'a ') + NAMES[r0.captured.t];
      var w0 = when(first), n0 = names[r0.seat];
      lines.push(pick([
        'First blood went to ' + n0 + ' on ' + w0 + ': ' + vic + ' fell.',
        n0 + ' drew first blood on ' + w0 + ', capturing ' + vic + '.',
        'The first capture came on ' + w0 + ', when ' + n0 + ' took ' + vic + '.'
      ], seed + 1));
    } else if (plies > 6) {
      lines.push('Not a single piece was captured: a war of nerves.');
    }

    // Queens falling
    var queens = [];
    h.forEach(function (r, i) {
      if (r.captured && !r.captured.dead && r.captured.t === 'q') queens.push(i);
    });
    queens.slice(0, 2).forEach(function (i, k) {
      var r = h[i];
      lines.push(pick(['A huge moment on ', 'Drama on ', 'The crowd gasped on '], seed + k) + when(i) + ': ' +
        names[r.seat] + ' captured ' + names[r.captured.o] + '\'s queen.');
    });

    // Checks
    var checks = names.map(function () { return 0; });
    h.forEach(function (r) { if (r.check) checks[r.seat]++; });
    var maxC = Math.max.apply(null, checks);
    if (maxC >= 3) {
      var aggressor = checks.indexOf(maxC);
      lines.push(names[aggressor] + pick([' was the most aggressive player, giving ', ' kept the pressure on with ', ' hunted kings relentlessly: '], seed + 2) + maxC + ' checks.');
    }

    // Promotions
    h.forEach(function (r, i) {
      var m = /=([QRBN])/.exec(r.san || '');
      if (m) lines.push(names[r.seat] + ' marched a pawn all the way and promoted it to a ' + NAMES[m[1].toLowerCase()] + ' on ' + when(i) + '.');
    });

    // Material swings (classic)
    if (!four) {
      var diff = 0, leader = 0, changes = 0, maxLead = 0, maxLeader = null;
      h.forEach(function (r) {
        if (r.captured) diff += (r.seat === 0 ? 1 : -1) * VAL[r.captured.t];
        var pm = /=([QRBN])/.exec(r.san || '');
        if (pm) diff += (r.seat === 0 ? 1 : -1) * (VAL[pm[1].toLowerCase()] - 1);
        var l = diff > 0 ? 1 : diff < 0 ? -1 : 0;
        if (l !== 0 && leader !== 0 && l !== leader) changes++;
        if (l !== 0) leader = l;
        if (Math.abs(diff) > maxLead) { maxLead = Math.abs(diff); maxLeader = diff > 0 ? 0 : 1; }
      });
      if (changes >= 2) lines.push('A real seesaw: the material lead changed hands ' + changes + ' times.');
      else if (maxLead >= 5 && maxLeader !== null) lines.push(names[maxLeader] + ' built a lead of ' + maxLead + ' points of material.');
      // castling
      var castled = [null, null];
      h.forEach(function (r, i) { if (/^O-O/.test(r.san) && castled[r.seat] === null) castled[r.seat] = i; });
      [0, 1].forEach(function (s) {
        if (castled[s] === null && len > 20) lines.push(names[s] + ' never castled, and the king stayed in the open.');
      });
    }

    // Eliminations (four)
    if (four) {
      var outs = [];
      h.forEach(function (r, i) {
        (r.events || []).forEach(function (e) {
          if (e.type === 'mate' || e.type === 'stalemate' || e.type === 'timeout' || e.type === 'resign') outs.push({ i: i, e: e, by: r.seat });
        });
      });
      outs.forEach(function (o, k) {
        var how = o.e.type === 'mate' ? (o.by !== o.e.seat ? 'checkmated by ' + names[o.by] : 'checkmated')
          : o.e.type === 'stalemate' ? 'stalemated' : o.e.type === 'timeout' ? 'out of time' : 'resigned';
        lines.push((k === 0 ? names[o.e.seat] + ' was the first to fall (' : names[o.e.seat] + ' followed (') + how + ', ' + when(o.i) + ').');
      });
    }

    // Ending
    var res = opts.result;
    if (res) {
      var last = h[h.length - 1];
      if (res.draw) {
        lines.push(pick(['In the end, nobody could break through: ', 'The armies laid down their arms: '], seed) + 'a draw by ' + res.reason + '.');
      } else {
        var w = res.winners.map(function (i) { return names[i]; });
        var wtxt = w.length > 1 ? w.join(' & ') : w[0];
        if (res.reason === 'checkmate' && last && !last.meta) {
          lines.push(wtxt + (w.length > 1 ? ' claimed' : ' claimed') + ' victory with the final blow ' + last.san + '.');
        } else if (res.reason === 'resign') {
          lines.push('Facing defeat, ' + names[last.seat] + ' resigned, and ' + wtxt + (w.length > 1 ? ' take' : ' takes') + ' the win.');
        } else if (res.reason === 'timeout') {
          lines.push('The clock had the final word: ' + wtxt + (w.length > 1 ? ' win' : ' wins') + ' on time.');
        } else if (opts.mode === 'ffa' && opts.scores) {
          var best = Math.max.apply(null, opts.scores);
          lines.push(wtxt + (w.length > 1 ? ' share' : ' takes') + ' the crown with ' + best + ' points.');
        } else {
          lines.push(wtxt + (w.length > 1 ? ' win' : ' wins') + ' by ' + res.reason + '.');
        }
      }
    }
    return lines;
  }

  /*
   * Fog of war: squares visible to `seats` (an array). game: {size, isValid, pieceAt}.
   * fwd(seat) -> [dx, dy] pawn direction. Returns {visible(x,y)}.
   */
  var KN = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
  var DIAG = [[1, 1], [1, -1], [-1, 1], [-1, -1]], ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  function vision(game, seats, fwd) {
    var n = game.size, vis = {};
    function see(x, y) { if (x >= 0 && y >= 0 && x < n && y < n && game.isValid(x, y)) vis[x + ',' + y] = true; }
    for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) {
      if (!game.isValid(x, y)) continue;
      var p = game.pieceAt(x, y);
      if (!p || p.dead || seats.indexOf(p.o) < 0) continue;
      see(x, y);
      var i, d, nx, ny;
      if (p.t === 'p') {
        var f = fwd(p.o);
        see(x + f[0], y + f[1]);
        if (!game.pieceAt(x + f[0], y + f[1])) see(x + 2 * f[0], y + 2 * f[1]);
        var caps = f[0] === 0 ? [[1, f[1]], [-1, f[1]]] : [[f[0], 1], [f[0], -1]];
        caps.forEach(function (c) { see(x + c[0], y + c[1]); });
      } else if (p.t === 'n' || p.t === 'k') {
        var st = p.t === 'n' ? KN : DIAG.concat(ORTHO);
        for (i = 0; i < st.length; i++) see(x + st[i][0], y + st[i][1]);
        if (p.t === 'k') { see(x + 2, y); see(x - 2, y); see(x, y + 2); see(x, y - 2); }
      } else {
        var dirs = p.t === 'b' ? DIAG : p.t === 'r' ? ORTHO : DIAG.concat(ORTHO);
        for (i = 0; i < dirs.length; i++) {
          d = dirs[i]; nx = x + d[0]; ny = y + d[1];
          while (nx >= 0 && ny >= 0 && nx < n && ny < n && game.isValid(nx, ny)) {
            see(nx, ny);
            if (game.pieceAt(nx, ny)) break;
            nx += d[0]; ny += d[1];
          }
        }
      }
    }
    return { visible: function (x, y) { return !!vis[x + ',' + y]; }, count: Object.keys(vis).length };
  }

  var Insight = { story: story, vision: vision };
  root.Insight = Insight;
  if (typeof module !== 'undefined' && module.exports) module.exports = Insight;
})(typeof window !== 'undefined' ? window : globalThis);
