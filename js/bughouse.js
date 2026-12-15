/*
 * Aurum Chess — Bughouse: two boards, four players, two teams, one device.
 * Team Sun plays White on board A and Black on board B; Team Moon the rest.
 * Every piece you capture is handed to your partner, who may drop it onto
 * an empty square instead of moving. Mate on either board, or a flag,
 * ends the match.
 * The engine below is DOM-free and covered by tests; the screen follows.
 */
(function (root) {
  'use strict';

  var ChessJS = root.ChessJS || (typeof require !== 'undefined' ? require('./vendor/chess.js') : null);
  var FILES = 'abcdefgh';
  var TYPES = ['q', 'r', 'b', 'n', 'p'];
  function sq(x, y) { return FILES[x] + (y + 1); }
  function xy(s) { return [s.charCodeAt(0) - 97, parseInt(s.slice(1), 10) - 1]; }
  function emptyPocket() { return { q: 0, r: 0, b: 0, n: 0, p: 0 }; }

  // Seats: 0 = A White, 1 = A Black, 2 = B White, 3 = B Black.
  var TEAM_OF_SEAT = [0, 1, 1, 0];
  function seatOf(b, color) { return b * 2 + (color === 'w' ? 0 : 1); }

  function BughouseMatch() {
    this.boards = [new ChessJS.Chess(), new ChessJS.Chess()];
    this.pockets = [{ w: emptyPocket(), b: emptyPocket() }, { w: emptyPocket(), b: emptyPocket() }];
    this.promoted = [{}, {}];
    this.history = [[], []];
    this.log = [];      // both boards, in the order things happened
    this.result = null; // { team, reason, board }
  }
  BughouseMatch.TEAM_OF_SEAT = TEAM_OF_SEAT;
  BughouseMatch.seatOf = seatOf;
  var P = BughouseMatch.prototype;

  P.turn = function (b) { return this.boards[b].turn(); };
  P.turnSeat = function (b) { return seatOf(b, this.turn(b)); };
  P.pieceAt = function (b, x, y) {
    var p = this.boards[b].get(sq(x, y));
    return p ? { t: p.type, o: p.color === 'w' ? 0 : 1, dead: false } : null;
  };
  P.isOver = function () { return !!this.result; };

  P.legalMovesFrom = function (b, x, y) {
    if (this.result) return [];
    var seen = {};
    return this.boards[b].moves({ square: sq(x, y), verbose: true }).filter(function (m) {
      if (seen[m.to]) return false; seen[m.to] = 1; return true;
    }).map(function (m) { return { to: xy(m.to), promo: !!m.promotion, capture: !!m.captured }; });
  };

  // Squares where the side to move on board b may drop a piece of type t.
  P.dropTargets = function (b, t) {
    if (this.result) return [];
    var c = this.boards[b], color = c.turn();
    if (!this.pockets[b][color][t]) return [];
    var out = [];
    for (var y = 0; y < 8; y++) {
      if (t === 'p' && (y === 0 || y === 7)) continue;
      for (var x = 0; x < 8; x++) {
        var s = sq(x, y);
        if (c.get(s)) continue;
        c.put({ type: t, color: color }, s);
        var bad = c.inCheck();
        c.remove(s);
        if (!bad) out.push([x, y]);
      }
    }
    return out;
  };

  P._give = function (b, capturerColor, type) {
    // to the partner: the other board, opposite colour
    var partnerColor = capturerColor === 'w' ? 'b' : 'w';
    this.pockets[1 - b][partnerColor][type]++;
  };

  P.move = function (b, from, to, promo) {
    if (this.result) return null;
    var c = this.boards[b], m;
    try { m = c.move({ from: sq(from[0], from[1]), to: sq(to[0], to[1]), promotion: promo || 'q' }); } catch (e) { return null; }
    if (!m) return null;
    var pr = this.promoted[b], capType = null;
    if (m.captured) {
      var capSq = m.flags.indexOf('e') >= 0 ? m.to[0] + m.from[1] : m.to;
      capType = pr[capSq] ? 'p' : m.captured; // promoted pieces go back as pawns
      delete pr[capSq];
      this._give(b, m.color, capType);
    }
    if (pr[m.from]) { pr[m.to] = true; delete pr[m.from]; }
    if (m.promotion) pr[m.to] = true;
    var rec = { board: b, seat: seatOf(b, m.color), san: m.san, from: xy(m.from), to: xy(m.to), captured: capType, piece: m.piece, check: c.inCheck() };
    this._after(b, rec);
    return rec;
  };

  P.drop = function (b, t, at) {
    if (this.result || TYPES.indexOf(t) < 0) return null;
    var ok = this.dropTargets(b, t).some(function (d) { return d[0] === at[0] && d[1] === at[1]; });
    if (!ok) return null;
    var c = this.boards[b], color = c.turn(), s = sq(at[0], at[1]);
    this.pockets[b][color][t]--;
    c.put({ type: t, color: color }, s);
    var parts = c.fen().split(' ');
    parts[1] = color === 'w' ? 'b' : 'w';
    parts[3] = '-';
    parts[4] = '0';
    if (color === 'b') parts[5] = String((parseInt(parts[5], 10) || 1) + 1);
    c.load(parts.join(' '), { skipValidation: true });
    var rec = { board: b, seat: seatOf(b, color), san: (t === 'p' ? '' : t.toUpperCase()) + '@' + s, drop: t, to: at.slice(), from: null, captured: null, piece: t, check: c.inCheck() };
    this._after(b, rec);
    return rec;
  };

  P._after = function (b, rec) {
    var st = this._boardState(b);
    if (st === 'mate') {
      rec.san += '#';
      var loser = this.boards[b].turn();
      this.result = { team: TEAM_OF_SEAT[seatOf(b, loser === 'w' ? 'b' : 'w')], reason: 'checkmate on board ' + 'AB'[b], board: b };
    } else {
      if (rec.check) rec.san += '+';
      if (st === 'stuck') this.result = { team: null, reason: 'no moves on board ' + 'AB'[b], board: b };
    }
    this.history[b].push(rec);
    this.log.push(rec);
  };

  // 'mate' (no move and no drop saves the king), 'stuck' (stalemate, nothing to drop) or 'play'.
  P._boardState = function (b) {
    var c = this.boards[b];
    if (c.moves().length) return 'play';
    var color = c.turn(), pocket = this.pockets[b][color], self = this;
    var canDrop = TYPES.some(function (t) { return pocket[t] && self.dropTargets(b, t).length; });
    if (canDrop) return 'play';
    return c.inCheck() ? 'mate' : 'stuck';
  };

  P.forfeit = function (seat, reason) {
    if (this.result) return;
    this.result = { team: 1 - TEAM_OF_SEAT[seat], reason: reason, board: seat >> 1, seat: seat };
  };
  P.agreeDraw = function () { if (!this.result) this.result = { team: null, reason: 'agreement' }; };

  P.lastMove = function (b) {
    var h = this.history[b][this.history[b].length - 1];
    return h ? { from: h.from || h.to, to: h.to } : null;
  };
  P.kingInCheck = function (b) {
    var c = this.boards[b];
    return c.inCheck() ? c.findPiece({ type: 'k', color: c.turn() }).map(xy) : [];
  };

  P.text = function (names) {
    var lines = ['Aurum Chess — Bughouse'];
    if (names) lines.push('Board A: ' + names[0] + ' (White) vs ' + names[1] + ' (Black)', 'Board B: ' + names[2] + ' (White) vs ' + names[3] + ' (Black)');
    if (this.result) lines.push('Result: ' + (this.result.team === null ? 'draw' : ['Team Sun', 'Team Moon'][this.result.team] + ' wins') + ' (' + this.result.reason + ')');
    lines.push('');
    this.log.forEach(function (r, i) { lines.push((i + 1) + '. ' + 'AB'[r.board] + ' ' + (r.seat % 2 ? '…' : '') + r.san); });
    return lines.join('\n');
  };

  root.BughouseMatch = BughouseMatch;
  if (typeof module !== 'undefined' && module.exports) { module.exports = BughouseMatch; return; }

  /* ================================================================== */
  /*  The screen                                                         */
  /* ================================================================== */
  var UI, S, $ = function (s) { return document.querySelector(s); };
  var SEAT_LABEL = ['A · White', 'A · Black', 'B · White', 'B · Black'];
  var TEAM = ['Team Sun', 'Team Moon'];
  var bh = { match: null, boards: [], names: null, colors: null, sel: [null, null], targets: [[], []], drop: [null, null], clocks: null, timer: null, inc: 0, last: 0, finished: false };

  function defaults() {
    var c = S.seatColors.classic;
    return { names: ['Player 1', 'Player 2', 'Player 3', 'Player 4'], time: '3+0', colors: [c[0], c[1]] };
  }

  function openSetup() {
    UI = root.AurumUI; S = UI.settings();
    var h = UI.h, d = bh.draft || (bh.draft = defaults());
    var body = h('div', { class: 'bh-setup' });
    body.appendChild(h('p', { class: 'muted' }, 'Two boards, four players. Partners sit side by side and play <b>opposite colours</b>. Every piece you capture goes to your partner, who may drop it on their board instead of moving.'));
    var grid = h('div', { class: 'bh-teams' });
    [0, 1].forEach(function (team) {
      var col = h('div', { class: 'bh-team' });
      col.appendChild(h('h4', {}, TEAM[team]));
      [0, 1, 2, 3].filter(function (s) { return TEAM_OF_SEAT[s] === team; }).forEach(function (s) {
        var lab = h('label', { class: 'roster-cell' });
        lab.appendChild(h('small', {}, 'Board ' + SEAT_LABEL[s]));
        var inp = h('input', { type: 'text', value: d.names[s], maxlength: 24, list: 'profileNames', autocomplete: 'off', 'aria-label': SEAT_LABEL[s] });
        inp.addEventListener('input', function () { d.names[s] = inp.value; });
        inp.addEventListener('focus', function () { inp.select(); });
        lab.appendChild(inp);
        col.appendChild(lab);
      });
      grid.appendChild(col);
    });
    body.appendChild(grid);
    var chips = h('div', { class: 'chips' });
    UI.TIMES.filter(function (t) { return t.id !== 'custom'; }).forEach(function (t) {
      var b = h('button', { class: 'chip' + (d.time === t.id ? ' active' : '') }, t.label);
      b.addEventListener('click', function () {
        d.time = t.id;
        Array.prototype.forEach.call(chips.children, function (x) { x.classList.toggle('active', x === b); });
      });
      chips.appendChild(b);
    });
    body.appendChild(h('h4', {}, 'Clock (each player)'));
    body.appendChild(chips);
    var row = h('div', { class: 'btn-row' });
    row.appendChild(h('button', { class: 'ghost', onclick: UI.closeModal }, 'Cancel'));
    row.appendChild(h('button', { class: 'primary', onclick: function () {
      d.names = d.names.map(function (n, i) { return root.Store.cleanName(n) || 'Player ' + (i + 1); });
      d.names.forEach(function (n) { root.Store.addProfile(n); });
      UI.closeModal();
      start(d);
    } }, 'Start Bughouse'));
    body.appendChild(row);
    UI.openModal('Bughouse', body);
  }

  function start(d) {
    bh.match = new BughouseMatch();
    bh.names = d.names.slice();
    bh.colors = [UI.safeColor(d.colors[0], '#f3e6c8'), UI.safeColor(d.colors[1], '#2a1d14')];
    var t = UI.timeSpec({ time: d.time, customMin: 10, customInc: 0 });
    bh.clocks = t ? [0, 0, 0, 0].map(function () { return t.min * 60000; }) : null;
    bh.inc = t ? t.inc * 1000 : 0;
    bh.sel = [null, null]; bh.targets = [[], []]; bh.drop = [null, null]; bh.finished = false;
    if (!bh.boards.length) {
      [0, 1].forEach(function (b) {
        bh.boards[b] = new root.Board($('#bhBoard' + b), {
          onPress: function (s) { return press(b, s); },
          onDrop: function (f, to) { return dragDrop(b, f, to); }
        });
      });
    }
    // Team Sun sits on one side of the table: White on A, Black on B.
    bh.boards[0].setup(8, 0, function () { return true; });
    bh.boards[1].setup(8, 2, function () { return true; });
    UI.show('bughouse');
    bh.boards.forEach(function (bd) { bd.intro(); });
    render();
    clearInterval(bh.timer);
    bh.last = performance.now();
    if (bh.clocks) bh.timer = setInterval(tick, 100);
    root.Sound.play('turn');
  }

  function color(o) { return bh.colors[o]; }
  function view(b) {
    var m = bh.match, turn = m.turn(b) === 'w' ? 0 : 1;
    return {
      pieceUrl: function (t, o) { return root.Pieces.url(t, color(o), S.pieceStyle); },
      pieceAngle: function () { return 0; },
      showLegal: S.showLegal, showLastMove: S.showLastMove, animMs: S.animations ? S.animSpeed : 0,
      pieceAt: function (x, y) { return m.pieceAt(b, x, y); },
      lastMove: m.lastMove(b), checks: m.kingInCheck(b),
      selected: bh.sel[b], targets: bh.targets[b],
      movable: function (p) { return !m.isOver() && p.o === turn; },
      animate: bh.anim && bh.anim.b === b ? bh.anim : null
    };
  }

  function render() {
    [0, 1].forEach(function (b) { bh.boards[b].render(view(b)); });
    bh.anim = null;
    renderTags();
    var m = bh.match, st = $('#bhStatus');
    if (m.result) st.textContent = (m.result.team === null ? 'Draw' : TEAM[m.result.team] + ' wins') + ' · ' + m.result.reason;
    else st.textContent = 'A: ' + bh.names[m.turnSeat(0)] + ' · B: ' + bh.names[m.turnSeat(1)];
  }

  function renderTags() {
    var m = bh.match, h = UI.h, esc = UI.esc;
    document.querySelectorAll('.bh-tag').forEach(function (tag) {
      var seat = +tag.dataset.seat, b = seat >> 1, col = seat % 2 ? 'b' : 'w';
      var active = !m.result && m.turnSeat(b) === seat;
      tag.classList.toggle('active', active);
      tag.classList.toggle('sun', TEAM_OF_SEAT[seat] === 0);
      tag.classList.toggle('moon', TEAM_OF_SEAT[seat] === 1);
      tag.innerHTML = '';
      var who = h('div', { class: 'who' }, '<span class="swatch-dot" data-bg="' + color(seat % 2) + '"></span><span class="nm">' + esc(bh.names[seat]) +
        ' <small>' + TEAM[TEAM_OF_SEAT[seat]].replace('Team ', '') + '</small></span>');
      tag.appendChild(who);
      var pocket = h('div', { class: 'pocket' });
      var pk = m.pockets[b][col];
      TYPES.forEach(function (t) {
        if (!pk[t]) return;
        var btn = h('button', { class: 'pk' + (bh.drop[b] === t && active ? ' on' : ''), 'aria-label': 'Drop ' + t, title: 'Drop' },
          '<img alt="" src="' + root.Pieces.url(t, color(seat % 2), S.pieceStyle) + '"><b>' + pk[t] + '</b>');
        btn.disabled = !active;
        btn.addEventListener('click', function () { pickDrop(b, t); });
        pocket.appendChild(btn);
      });
      if (!pocket.children.length) pocket.appendChild(h('span', { class: 'muted small' }, 'pocket empty'));
      tag.appendChild(pocket);
      if (bh.clocks) {
        var ck = h('span', { class: 'clock' + (bh.clocks[seat] < 20000 ? ' low' : '') }, UI.fmtClock(bh.clocks[seat]));
        ck.dataset.seat = seat;
        tag.appendChild(ck);
      }
      UI.paint(tag);
    });
  }

  function pickDrop(b, t) {
    if (bh.match.isOver()) return;
    root.Sound.unlock();
    if (bh.drop[b] === t) { bh.drop[b] = null; bh.targets[b] = []; }
    else {
      bh.drop[b] = t; bh.sel[b] = null;
      bh.targets[b] = bh.match.dropTargets(b, t).map(function (d) { return { to: d }; });
      if (!bh.targets[b].length) { UI.toast('No legal square for that piece', 1100); bh.drop[b] = null; }
    }
    render();
  }

  function press(b, s) {
    var m = bh.match;
    if (m.isOver() || UI.isOverlayOpen()) return false;
    root.Sound.unlock();
    var hit = bh.targets[b].some(function (t) { return t.to[0] === s[0] && t.to[1] === s[1]; });
    if (bh.drop[b] && hit) { doDrop(b, bh.drop[b], s); return false; }
    if (bh.sel[b] && hit) { tryMove(b, bh.sel[b], s); return false; }
    var p = m.pieceAt(b, s[0], s[1]), turn = m.turn(b) === 'w' ? 0 : 1;
    bh.drop[b] = null;
    if (p && p.o === turn) {
      bh.sel[b] = s;
      bh.targets[b] = m.legalMovesFrom(b, s[0], s[1]);
      render();
      return true;
    }
    bh.sel[b] = null; bh.targets[b] = [];
    render();
    return false;
  }
  function dragDrop(b, from, to) {
    var ok = bh.match.legalMovesFrom(b, from[0], from[1]).some(function (t) { return t.to[0] === to[0] && t.to[1] === to[1]; });
    if (!ok) { root.Sound.play('illegal'); return false; }
    bh.noAnim = true;
    tryMove(b, from, to);
    return true;
  }
  function tryMove(b, from, to) {
    var t = bh.match.legalMovesFrom(b, from[0], from[1]).filter(function (x) { return x.to[0] === to[0] && x.to[1] === to[1]; })[0];
    if (!t) return;
    if (t.promo) {
      var col = color(bh.match.turn(b) === 'w' ? 0 : 1);
      UI.showPromo(col, function (type) { commit(b, bh.match.move(b, from, to, type), from, to); });
    } else commit(b, bh.match.move(b, from, to), from, to);
  }
  function doDrop(b, t, at) { commit(b, bh.match.drop(b, t, at), null, at); }

  function commit(b, rec, from, to) {
    if (!rec) { root.Sound.play('illegal'); return; }
    if (bh.clocks && bh.inc) bh.clocks[rec.seat] += bh.inc;
    bh.sel[b] = null; bh.targets[b] = []; bh.drop[b] = null;
    if (from && !bh.noAnim) bh.anim = { b: b, from: from, to: to };
    bh.noAnim = false;
    root.Sound.play(rec.drop ? 'promote' : rec.captured ? 'capture' : 'move');
    if (rec.check) setTimeout(function () { root.Sound.play('check'); }, 90);
    if (rec.captured) {
      // a little flash on the partner's pocket
      var partner = rec.seat % 2 === 0 ? (1 - b) * 2 + 1 : (1 - b) * 2;
      setTimeout(function () {
        var tag = document.querySelector('.bh-tag[data-seat="' + partner + '"]');
        if (tag) { tag.classList.remove('gift'); void tag.offsetWidth; tag.classList.add('gift'); }
      }, 30);
    }
    render();
    if (bh.match.isOver()) finish();
  }

  function tick() {
    var now = performance.now(), dt = now - bh.last;
    bh.last = now;
    var m = bh.match;
    if (!bh.clocks || m.isOver() || document.hidden || UI.isOverlayOpen() || root.AurumApp.screen !== 'bughouse' || bh.paused) return;
    [0, 1].forEach(function (b) {
      var s = m.turnSeat(b);
      bh.clocks[s] = Math.max(0, bh.clocks[s] - dt);
      if (bh.clocks[s] <= 0 && !m.isOver()) { m.forfeit(s, bh.names[s] + ' ran out of time'); }
    });
    document.querySelectorAll('.bh-tag .clock').forEach(function (el) {
      var s = +el.dataset.seat;
      el.textContent = UI.fmtClock(bh.clocks[s]);
      el.classList.toggle('low', bh.clocks[s] < 20000);
    });
    if (m.isOver()) { render(); finish(); }
  }

  function finish() {
    if (bh.finished) return;
    bh.finished = true;
    clearInterval(bh.timer);
    var r = bh.match.result, h = UI.h, esc = UI.esc;
    [0, 1, 2, 3].forEach(function (s) {
      root.Store.recordResult(bh.names[s], 'bughouse', r.team === null ? 'draw' : TEAM_OF_SEAT[s] === r.team ? 'win' : 'loss');
    });
    root.Sound.play('end');
    if (r.team !== null) UI.confetti();
    setTimeout(function () {
      var body = h('div');
      var winners = r.team === null ? [] : [0, 1, 2, 3].filter(function (s) { return TEAM_OF_SEAT[s] === r.team; });
      body.appendChild(h('div', { class: 'result-hero' },
        '<div class="crown"><img alt="" class="crown-img" src="' + root.Pieces.url('k', '#d9a94e', S.pieceStyle) + '"></div>' +
        '<h2>' + (r.team === null ? 'Draw' : esc(TEAM[r.team]) + ' wins') + '</h2><p>' + esc(winners.map(function (s) { return bh.names[s]; }).join(' & ')) + (winners.length ? ' · ' : '') + esc(r.reason) + ' · ' + bh.match.log.length + ' moves</p>'));
      var row = h('div', { class: 'btn-row' });
      row.appendChild(h('button', { class: 'primary', onclick: function () { UI.closeModal(); start({ names: bh.names, time: bh.draft.time, colors: bh.colors }); } }, 'Rematch'));
      row.appendChild(h('button', { class: 'ghost', onclick: function () {
        UI.closeModal();
        // swap partners across the boards: everyone gets a new teammate
        var n = bh.names;
        start({ names: [n[0], n[3], n[2], n[1]], time: bh.draft.time, colors: bh.colors });
      } }, 'Swap partners'));
      row.appendChild(h('button', { class: 'ghost', onclick: function () { UI.closeModal(); exportText(); } }, 'Export'));
      row.appendChild(h('button', { class: 'ghost', onclick: function () { UI.closeModal(); leave(); } }, 'Home'));
      body.appendChild(row);
      UI.openModal('Bughouse over', body);
    }, 650);
  }

  function exportText() {
    var text = bh.match.text(bh.names);
    var blob = new Blob([text], { type: 'text/plain' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'aurum-bughouse.txt';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function leave() {
    if (bh.match && !bh.match.isOver() && bh.match.log.length) {
      UI.confirmDialog('Leave Bughouse?', 'This match is not saved and will be lost.', 'Leave', function () { clearInterval(bh.timer); UI.goHome(); });
      return;
    }
    clearInterval(bh.timer);
    UI.goHome();
  }

  function resign() {
    var m = bh.match;
    if (!m || m.isOver()) return;
    var h = UI.h, body = h('div');
    body.appendChild(h('p', {}, 'Which team gives up?'));
    var row = h('div', { class: 'btn-row' });
    [0, 1].forEach(function (team) {
      row.appendChild(h('button', { class: 'ghost', onclick: function () {
        UI.closeModal();
        var seat = [0, 1, 2, 3].filter(function (s) { return TEAM_OF_SEAT[s] === team; })[0];
        m.forfeit(seat, TEAM[team] + ' resigned');
        render(); finish();
      } }, TEAM[team]));
    });
    row.appendChild(h('button', { class: 'ghost', onclick: function () { UI.closeModal(); m.agreeDraw(); render(); finish(); } }, 'Agree a draw'));
    body.appendChild(row);
    UI.openModal('Resign or draw', body);
  }

  function pause() {
    if (!bh.match || bh.match.isOver()) return;
    bh.paused = !bh.paused;
    $('#bhPause').classList.toggle('on', bh.paused);
    UI.toast(bh.paused ? 'Clocks paused' : 'Clocks running', 900);
  }

  function wire() {
    $('#bhHome').addEventListener('click', leave);
    $('#bhResign').addEventListener('click', resign);
    $('#bhPause').addEventListener('click', pause);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire); else wire();

  root.Bughouse = { openSetup: openSetup, state: bh };
})(typeof window !== 'undefined' ? window : globalThis);
