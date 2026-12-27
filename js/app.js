/*
 * Aurum Chess — app controller: screens, setup, hot-seat flow, clocks,
 * bots, review, settings, stats. Everything runs locally and offline.
 */
(function () {
  'use strict';

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function h(tag, attrs, html) {
    var e = document.createElement(tag);
    for (var k in attrs || {}) {
      if (k === 'class') e.className = attrs[k];
      else if (k === 'style') e.style.cssText = attrs[k]; // CSSOM: allowed under a strict CSP
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), attrs[k]);
      else if (attrs[k] !== null && attrs[k] !== undefined) e.setAttribute(k, attrs[k]);
    }
    if (html !== undefined) { e.innerHTML = html; paint(e); }
    return e;
  }
  // Colours in generated markup travel as data-bg / data-fg and are applied
  // through CSSOM after validation, so no inline style attributes are needed
  // (the site ships a CSP without 'unsafe-inline').
  var HEX = /^#[0-9a-fA-F]{6}$/;
  function safeColor(c, fallback) { return HEX.test(String(c)) ? String(c) : (fallback || '#8c8579'); }
  function paint(root) {
    if (!root || !root.querySelectorAll) return root;
    Array.prototype.forEach.call(root.querySelectorAll('[data-bg],[data-fg]'), function (el) {
      if (el.dataset.bg) el.style.background = safeColor(el.dataset.bg);
      if (el.dataset.fg) el.style.color = safeColor(el.dataset.fg);
    });
    return root;
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
  }

  var S = Store.settings();
  var MODES = {
    classic: { title: 'Classic', seats: ['White', 'Black'], homeRot: [0, 2], four: false },
    ffa: { title: 'Four Kingdoms', seats: ['Red', 'Blue', 'Yellow', 'Green'], homeRot: [0, 1, 2, 3], four: true },
    teams: { title: 'Alliance', seats: ['Red', 'Blue', 'Yellow', 'Green'], homeRot: [0, 1, 2, 3], four: true },
    relay: { title: 'Relay', seats: ['White', 'Black'], homeRot: [0, 2], four: false, team: true },
    handbrain: { title: 'Hand & Brain', seats: ['White', 'Black'], homeRot: [0, 2], four: false, team: true }
  };
  var VARIANT_LIST = [
    ['standard', 'Standard chess'], ['chess960', 'Chess960 · shuffled back rank'], ['threecheck', 'Three-Check'],
    ['koth', 'King of the Hill'], ['dice', 'Dice Chess'], ['armageddon', 'Armageddon · Black has draw odds'], ['duck', 'Duck Chess']
  ];
  var VARIANT_INFO = {
    chess960: 'Chess960 — the back rank is shuffled. Castle by moving your king onto its rook (or to the g/c-file).',
    threecheck: 'Three-Check — give check three times to win, or checkmate as usual.',
    koth: 'King of the Hill — walk your king to one of the four centre squares to win.',
    dice: 'Dice Chess — each turn a die picks which kind of piece you must move.',
    armageddon: 'Armageddon — White has more time, but a draw counts as a win for Black.',
    duck: 'Duck Chess — move a piece, then move the duck. No check: capture the king to win.'
  };
  var PIECE_NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  var TIMES = [
    { id: 'none', label: 'No clock' }, { id: '1+0', label: '1 + 0' }, { id: '3+2', label: '3 + 2' },
    { id: '5+0', label: '5 + 0' }, { id: '10+0', label: '10 + 0' }, { id: '15+10', label: '15 + 10' },
    { id: '30+0', label: '30 + 0' }, { id: 'custom', label: 'Custom' }
  ];
  // Saved games use bot1..bot5 for the original bots; newer ones are stored under their bot id.
  var OLD_CTRL = { aurum1: 'bot1', aurum2: 'bot2', aurum3: 'bot3', aurum4: 'bot4', axrlen: 'bot5' };
  var BOT_ID = {}, BOT_NAMES = {};
  var CLASSIC_BOTS = window.AurumBots.LIST.map(function (b, i) {
    var c = OLD_CTRL[b.id] || b.id;
    BOT_ID[c] = b.id; BOT_NAMES[c] = b.name;
    return [c, 'Computer ' + (i + 1) + ' · ' + b.name];
  });
  var FOUR_BOTS = [['bot1', 'Bot · Easy'], ['bot2', 'Bot · Normal']];
  var BOARD_THEMES = [
    ['walnut', 'Walnut'], ['honey', 'Honey Gold'], ['mahogany', 'Mahogany'], ['ebony', 'Ebony & Gold'],
    ['espresso', 'Espresso'], ['sandstone', 'Sandstone'], ['contrast', 'High contrast']
  ];
  var VALUE = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0, d: 0 };
  var OUT_LABEL = { checkmate: 'checkmated', stalemate: 'stalemated', resign: 'resigned', timeout: 'out of time' };
  function outLabel(r) { return OUT_LABEL[r] || r; }

  var app = {
    screen: 'home',
    setup: null,
    game: null,
    board: null,
    selected: null,
    targets: [],
    hint: null,
    review: null,
    clocks: null,
    lastTick: 0,
    paused: false,
    passOpen: false,
    animNext: null,
    botToken: 0,
    manualRot: null,
    finished: false
  };

  /* ================================================================== */
  /*  Settings application                                               */
  /* ================================================================== */
  function applySettings() {
    document.body.className = document.body.className.replace(/\btheme-\S+/g, '').trim();
    document.body.classList.add('theme-' + S.boardTheme);
    document.body.classList.toggle('hide-coords', !S.showCoords);
    document.body.classList.toggle('no-glow', !S.ambientGlow);
    document.body.classList.toggle('calm', !S.animations);
    Sound.setEnabled(S.sound);
    Sound.setVolume(S.volume);
    var sb = $('#gSound');
    if (sb) sb.innerHTML = '<i class="ic ' + (S.sound ? 'ic-sound' : 'ic-mute') + '"></i>';
  }
  function saveSettings() { Store.saveSettings(S); applySettings(); }

  /* ================================================================== */
  /*  Screens                                                            */
  /* ================================================================== */
  var SCREEN_DEPTH = { home: 0, setup: 1, tourney: 1, game: 2, bughouse: 2 };
  function show(name) {
    var from = app.screen;
    var dir = from && SCREEN_DEPTH[name] < SCREEN_DEPTH[from] ? 'back' : 'forward';
    app.screen = name;
    Motion.go(function () {
      $$('.screen').forEach(function (s) { s.classList.toggle('active', s.id === name); });
      if (name === 'home') refreshHome();
      Motion.enter($('#' + name));
    }, dir);
  }

  function refreshHome() {
    var saved = Store.loadGame();
    var btn = $('#resumeBtn');
    if (saved && saved.setup && !saved.finished) {
      var m = MODES[saved.setup.mode] || MODES.classic;
      var vn = saved.setup.variant && saved.setup.variant !== 'standard' && saved.setup.mode === 'classic' ? variantLabel(saved.setup.variant) + ' · ' : '';
      var names = saved.setup.players.map(function (p) { return p.name; }).join(' · ');
      $('#resumeInfo').textContent = vn + m.title + ' — ' + names + ' — move ' + (saved.ply || 0);
      btn.classList.remove('hidden');
    } else btn.classList.add('hidden');
  }

  /* ================================================================== */
  /*  Setup screen                                                       */
  /* ================================================================== */
  function defaultSetup(mode) {
    var m = MODES[mode];
    var colors = m.four ? S.seatColors.four : S.seatColors.classic;
    return {
      mode: mode,
      players: m.seats.map(function (name, i) {
        return { name: name, ctrl: 'human', color: colors[i], coach: false };
      }),
      time: 'none', customMin: 10, customInc: 5,
      odds: 'none', promoRank: 8, winCondition: 'points', fog: false, whispers: true,
      variant: 'standard', hbSwap: true,
      roster: m.team ? [[m.seats[0] + ' 1', m.seats[0] + ' 2'], [m.seats[1] + ' 1', m.seats[1] + ' 2']] : null
    };
  }
  function variantLabel(v) {
    for (var i = 0; i < VARIANT_LIST.length; i++) if (VARIANT_LIST[i][0] === v) return VARIANT_LIST[i][1].split(' · ')[0];
    return 'Standard';
  }

  function openSetup(mode, variant) {
    var last = Store.lastSetup(mode);
    var s = defaultSetup(mode);
    if (last) {
      last = Store.sanitizeSetup(last);
      for (var k in last) s[k] = last[k];
      // keep colours in sync with the settings defaults unless customised here
      s.players = s.players.slice(0, MODES[mode].seats.length);
      if (MODES[mode].team && !s.roster) s.roster = defaultSetup(mode).roster;
    }
    if (variant) s.variant = variant;
    app.setupDraft = s;
    $('#setupTitle').textContent = MODES[mode].title;
    renderSetup();
    show('setup');
  }

  // Computer players in two-seat games are named after the bot, so it is clear who is who.
  var AUTO_NAME = new RegExp('^(White|Black|Player.*|(Aurum )?Bot (White|Black)|(aureon\\.axrlen|' +
    window.AurumBots.LIST.map(function (b) { return b.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')( (White|Black))?)$');
  function nameBots(setup) {
    var m = MODES[setup.mode];
    if (m.four) return;
    setup.players.forEach(function (p, i) {
      if (p.ctrl === 'human' || !AUTO_NAME.test(p.name)) return;
      var twin = setup.players.some(function (o, j) { return j !== i && o.ctrl === p.ctrl; });
      p.name = BOT_NAMES[p.ctrl] + (twin ? ' ' + m.seats[i] : '');
    });
  }

  function ctrlOptions(mode) {
    return [['human', 'Human']].concat(!MODES[mode].four ? CLASSIC_BOTS : FOUR_BOTS);
  }

  function renderSetup() {
    var s = app.setupDraft, mode = s.mode, m = MODES[mode];
    nameBots(s);
    var dl = $('#profileNames');
    dl.innerHTML = Store.profileNames().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('');

    var list = $('#seatList');
    list.innerHTML = '';
    s.players.forEach(function (p, i) {
      var row = h('div', { class: 'seat' });
      var badgeText = mode === 'teams' ? (i % 2 === 0 ? 'Team Sun' : 'Team Moon') + ' · ' + m.seats[i] + ' side'
        : mode === 'ffa' ? m.seats[i] + ' · ' + ['bottom', 'left', 'top', 'right'][i]
        : m.team ? (i === 0 ? 'Team White · moves first' : 'Team Black')
        : (i === 0 ? 'White · moves first' : 'Black');
      var badge = h('div', { class: 'team-badge' }, '<span>' + badgeText + '</span>');
      if (p.ctrl === 'human' && !m.team) {
        var cc = h('button', { class: 'coach-chip' + (p.coach ? ' on' : ''), title: 'Coach warns before blunders and offers a free take-back' }, (p.coach ? '✓ ' : '') + 'Coach');
        cc.addEventListener('click', function () { p.coach = !p.coach; Sound.play('click'); renderSetup(); });
        badge.appendChild(cc);
      }
      row.appendChild(badge);
      var sw = h('label', { class: 'swatch', title: 'Piece colour' });
      var img = h('img', { alt: '', src: Pieces.url('k', p.color, S.pieceStyle) });
      var col = h('input', { type: 'color', value: p.color });
      col.addEventListener('input', function () { p.color = col.value; img.src = Pieces.url('k', p.color, S.pieceStyle); });
      sw.appendChild(col); sw.appendChild(img);
      var name = h('input', { type: 'text', value: p.name, maxlength: 24, list: 'profileNames', 'aria-label': 'Player name', autocomplete: 'off' });
      name.addEventListener('input', function () { p.name = name.value; renderRivals(); });
      name.addEventListener('focus', function () { name.select(); });
      var sel = h('select', { 'aria-label': 'Controller' });
      ctrlOptions(mode).forEach(function (o) {
        var opt = h('option', { value: o[0] }, o[1]);
        if (o[0] === p.ctrl) opt.selected = true;
        sel.appendChild(opt);
      });
      sel.addEventListener('change', function () {
        p.ctrl = sel.value;
        if (p.ctrl !== 'human' && m.four && /^(Red|Blue|Yellow|Green|Player.*)$/.test(p.name)) {
          p.name = 'Bot ' + m.seats[i];
        } else if (p.ctrl === 'human' && (/Bot /.test(p.name) || (!m.four && AUTO_NAME.test(p.name)))) {
          p.name = m.seats[i];
        }
        renderSetup();
      });
      row.appendChild(sw); row.appendChild(name); row.appendChild(sel);
      if (m.team && p.ctrl === 'human') row.appendChild(rosterEditor(s, i));
      list.appendChild(row);
    });
    renderRivals();

    var chips = $('#timeChips');
    chips.innerHTML = '';
    TIMES.forEach(function (t) {
      var c = h('button', { class: 'chip' + (s.time === t.id ? ' active' : '') }, t.label);
      c.addEventListener('click', function () { s.time = t.id; Sound.play('click'); renderSetup(); });
      chips.appendChild(c);
    });
    $('#customTime').classList.toggle('hidden', s.time !== 'custom');
    $('#ctMin').value = s.customMin; $('#ctInc').value = s.customInc;

    var vo = $('#variantOpts');
    vo.innerHTML = '';
    function selectField(label, sub, options, value, onChange) {
      var f = h('div', { class: 'field' });
      f.appendChild(h('div', { class: 'lbl' }, '<span>' + label + '</span>' + (sub ? '<small>' + sub + '</small>' : '')));
      var sel = h('select');
      options.forEach(function (o) {
        var op = h('option', { value: o[0] }, o[1]);
        if (String(o[0]) === String(value)) op.selected = true;
        sel.appendChild(op);
      });
      sel.addEventListener('change', function () { onChange(sel.value); });
      f.appendChild(sel);
      vo.appendChild(f);
    }
    function toggleOpt(label, sub, key) {
      var f = h('div', { class: 'field' });
      f.appendChild(h('div', { class: 'lbl' }, '<span>' + label + '</span><small>' + sub + '</small>'));
      var sw = h('label', { class: 'switch' });
      var inp = h('input', { type: 'checkbox' });
      inp.checked = !!s[key];
      inp.addEventListener('change', function () { s[key] = inp.checked; Sound.play('click'); });
      sw.appendChild(inp); sw.appendChild(h('span'));
      f.appendChild(sw);
      vo.appendChild(f);
    }
    if (mode === 'classic') {
      selectField('Variant', 'Same board, different rules', VARIANT_LIST, s.variant, function (v) { s.variant = v; renderSetup(); });
      if (VARIANT_INFO[s.variant]) vo.appendChild(h('p', { class: 'muted variant-note' }, esc(VARIANT_INFO[s.variant])));
      if (s.variant !== 'chess960' && s.variant !== 'duck') {
        selectField('Handicap', 'White plays without a piece (for uneven skill levels)',
          [['none', 'None'], ['pawn', 'Pawn odds'], ['knight', 'Knight odds'], ['rook', 'Rook odds'], ['queen', 'Queen odds']],
          s.odds, function (v) { s.odds = v; });
      }
    } else if (m.team) {
      vo.appendChild(h('p', { class: 'muted variant-note' }, s.mode === 'relay'
        ? 'Teammates take turns move by move: leg 1 plays the first move, leg 2 the next, and so on. Nobody may talk tactics. The device is passed to the next member every turn.'
        : 'The <b>Brain</b> names a piece type; the <b>Hand</b> must move a piece of that type, without discussion. The device changes hands between them.'));
      if (s.mode === 'handbrain') toggleOpt('Swap roles every move', 'Brain and Hand trade places after each team move', 'hbSwap');
    } else {
      selectField('Pawn promotion', 'Where pawns become queens',
        [[8, '8th rank (centre)'], [11, '11th rank (deep)']], s.promoRank, function (v) { s.promoRank = parseInt(v, 10); });
      if (mode === 'ffa') {
        selectField('Winner', 'How the game is decided',
          [['points', 'Most points'], ['survival', 'Last king standing']], s.winCondition, function (v) { s.winCondition = v; });
      } else {
        toggleOpt('Partner whispers', 'Leave a sealed note for your partner. Only they can open it on their turn.', 'whispers');
        vo.appendChild(h('p', { class: 'muted', style: 'margin:8px 0 0;font-size:13px' },
          'Partners sit opposite each other: <b>Red + Yellow</b> (Team Sun) vs <b>Blue + Green</b> (Team Moon). Checkmate either enemy king to win.'));
      }
    }
    if (mode === 'classic' && s.variant === 'duck') return;
    toggleOpt('Fog of war', 'You only see squares your own pieces can reach' + (mode === 'teams' ? ' (shared with your partner)' : '') + '. The hand-off screen turns on automatically.', 'fog');
  }

  // Team members for Relay / Hand & Brain.
  function rosterEditor(s, seat) {
    var hb = s.mode === 'handbrain';
    var r = s.roster[seat];
    var box = h('div', { class: 'roster' });
    r.forEach(function (nm, j) {
      var cell = h('label', { class: 'roster-cell' });
      cell.appendChild(h('small', {}, hb ? (j === 0 ? 'Brain first' : 'Hand first') : 'Leg ' + (j + 1)));
      var inp = h('input', { type: 'text', value: nm, maxlength: 24, list: 'profileNames', 'aria-label': 'Team member', autocomplete: 'off' });
      inp.addEventListener('input', function () { r[j] = inp.value; });
      inp.addEventListener('focus', function () { inp.select(); });
      cell.appendChild(inp);
      box.appendChild(cell);
    });
    if (!hb) {
      var tools = h('div', { class: 'roster-tools' });
      if (r.length < 4) tools.appendChild(h('button', { class: 'chip', onclick: function () { r.push(MODES[s.mode].seats[seat] + ' ' + (r.length + 1)); Sound.play('click'); renderSetup(); } }, '+ Member'));
      if (r.length > 1) tools.appendChild(h('button', { class: 'chip', onclick: function () { r.pop(); Sound.play('click'); renderSetup(); } }, '− Member'));
      box.appendChild(tools);
    }
    return box;
  }

  function renderRivals() {
    var box = $('#rivalBox');
    if (!box || !app.setupDraft) return;
    var ps = app.setupDraft.players.filter(function (p) { return p.ctrl === 'human' && p.name.trim(); });
    var out = [];
    for (var i = 0; i < ps.length; i++) for (var j = i + 1; j < ps.length; j++) {
      var r = Store.rivalry(ps[i].name, ps[j].name);
      if (r) out.push(Store.rivalryText(r));
    }
    box.innerHTML = out.slice(0, 4).map(function (t) { return '<div class="rivalry">⚔ <span>' + esc(t) + '</span></div>'; }).join('');
  }

  function timeSpec(s) {
    if (s.time === 'none') return null;
    if (s.time === 'custom') return { min: Math.max(1, +s.customMin || 10), inc: Math.max(0, +s.customInc || 0) };
    var p = s.time.split('+');
    return { min: +p[0], inc: +p[1] };
  }

  /* ================================================================== */
  /*  Game lifecycle                                                     */
  /* ================================================================== */
  function modeOf() { return MODES[app.setup.mode]; }
  function seatCount() { return app.setup.players.length; }
  function isFour() { return modeOf().four; }
  function ctrl(seat) { return app.setup.players[seat].ctrl; }
  function isHuman(seat) { return ctrl(seat) === 'human'; }
  function seatName(seat) { return app.setup.players[seat].name || modeOf().seats[seat]; }
  function seatColor(seat) { return safeColor(app.setup.players[seat].color); }
  function alive(seat) { return isFour() ? app.game.state.alive[seat] : true; }
  function humanSeats() {
    var r = [];
    for (var i = 0; i < seatCount(); i++) if (isHuman(i) && alive(i)) r.push(i);
    return r;
  }
  function isTeamMode() { return !!modeOf().team; }
  function isDuck() { return app.game && app.game.variant === 'duck'; }
  function variantOf() { return app.game && app.game.variant || 'standard'; }
  function teamMoves(seat) { return app.game.history.filter(function (h) { return !h.meta && h.seat === seat; }).length; }
  function roster(seat) {
    var r = (app.setup.roster || [])[seat] || [];
    r = r.filter(function (x) { return x; });
    return r.length ? r : [seatName(seat)];
  }
  function relayActor(seat) { var r = roster(seat); return r[teamMoves(seat) % r.length]; }
  function hbRoles(seat) {
    var r = roster(seat), k = app.setup.hbSwap ? teamMoves(seat) % 2 : 0;
    return { brain: r[k % r.length], hand: r[(k + 1) % r.length] };
  }
  // Who physically moves for this seat right now.
  function actorName(seat) {
    if (!isTeamMode() || !isHuman(seat)) return seatName(seat);
    if (app.setup.mode === 'relay') return relayActor(seat);
    var r = hbRoles(seat);
    return app.hb && app.hb.seat === seat && app.hb.type ? r.hand : r.brain;
  }
  function gameOver() { return app.game.isOver(); }
  function gameResult() { return isFour() ? app.game.state.result : app.game.result(); }

  function newGame(setup, savedGame, savedClocks, extras) {
    cancelBot();
    extras = extras || {};
    app.setup = setup;
    app.whispers = extras.whispers || {};
    app.coachLeft = extras.coachLeft || setup.players.map(function () { return 3; });
    app.pendingCoach = null; app.threats = null; app.deliverAfterPass = null;
    app.hb = null; app.botDuck = null;
    if (savedGame) {
      app.game = savedGame.kind === 'four' ? FourGame.deserialize(savedGame) : savedGame.kind === 'duck' ? DuckGame.deserialize(savedGame) : ClassicGame.deserialize(savedGame);
    } else if (setup.mode === 'classic' && setup.variant === 'duck') {
      app.game = new DuckGame();
    } else if (!MODES[setup.mode].four) {
      app.game = new ClassicGame({ odds: setup.mode === 'classic' ? setup.odds : 'none', variant: setup.mode === 'classic' ? setup.variant : 'standard' });
    } else {
      app.game = new FourGame({ mode: setup.mode, promoRank: setup.promoRank, winCondition: setup.winCondition });
    }
    var t = timeSpec(setup);
    app.inc = t ? t.inc * 1000 : 0;
    app.clocks = savedClocks || (t ? setup.players.map(function () { return t.min * 60000; }) : null);
    // Armageddon: Black gets less time (about four fifths) in exchange for draw odds.
    if (!savedClocks && app.clocks && app.game.variant === 'armageddon') app.clocks[1] = Math.max(30000, Math.round(app.clocks[0] * 0.8 / 1000) * 1000);
    app.selected = null; app.targets = []; app.hint = null; app.review = null;
    app.finished = gameOver();
    app.manualRot = null;
    app.lastMover = null;
    $('#boardFrame').classList.toggle('four', isFour());
    $('#boardFrame').classList.toggle('classic', !isFour());
    $('#moveList').classList.toggle('four', isFour());
    show('game');
    setupBoard(desiredRotation(true));
    app.board.intro();
    renderAll();
    if (!app.finished) {
      startClock();
      afterTurnChange(true);
      if (!savedGame) announceRivalry();
    }
  }

  function announceRivalry() {
    var hs = humanSeats();
    if (hs.length !== 2) return;
    var r = Store.rivalry(seatName(hs[0]), seatName(hs[1]));
    if (r) setTimeout(function () { toast('⚔ ' + Store.rivalryText(r), 2400); }, 350);
  }

  function desiredRotation(initial) {
    var m = modeOf();
    if (!S.autoRotate) {
      if (app.manualRot !== null) return app.manualRot;
      var hs = humanSeats();
      return hs.length ? m.homeRot[hs[0]] : 0;
    }
    var humans = humanSeats();
    var turn = app.game.turn();
    if (humans.length === 0) return app.board ? app.board.r : 0;
    if (humans.length === 1) return m.homeRot[humans[0]];
    if (isHuman(turn)) return m.homeRot[turn];
    return initial ? m.homeRot[humans[0]] : app.board.r;
  }

  function setupBoard(rot) {
    var g = app.game;
    app.board.setup(g.size, rot, function (x, y) { return g.isValid(x, y); });
  }

  function maybeRotate() {
    var want = desiredRotation(false);
    if (want !== app.board.r) {
      setupBoard(want);
      var f = $('#boardFrame');
      f.classList.remove('spin'); void f.offsetWidth; f.classList.add('spin');
    }
  }

  function afterTurnChange(initial) {
    if (gameOver()) return;
    var turn = app.game.turn();
    if (S.autoRotate) maybeRotate();
    if (variantOf() === 'dice' && !app.game.die) rollDice();
    renderAll();
    if (!isHuman(turn)) { scheduleBot(); return; }
    if (isTeamMode()) { teamTurnStart(turn); return; }
    var humans = humanSeats();
    var wantPass = (S.passScreen || app.setup.fog) && humans.length >= 2;
    if (wantPass && (!initial ? app.lastMover !== null && app.lastMover !== turn : app.setup.fog)) {
      if (app.whispers[turn]) app.deliverAfterPass = turn;
      showPass(turn);
    } else {
      if (!initial && humans.length >= 2) Sound.play('turn');
      if (app.whispers[turn]) setTimeout(function () { deliverWhisper(turn); }, 250);
    }
  }

  /* ---------------- Dice Chess ---------------- */
  function rollDice() {
    var seq = app.game.rollDie();
    persist();
    var chip = $('#dieChip');
    if (!chip) return;
    var seat = app.game.turn(), faces = seq.length ? seq : [app.game.die];
    chip.classList.remove('hidden', 'rolling');
    void chip.offsetWidth;
    if (!Motion.calm() && faces.length) chip.classList.add('rolling');
    var i = 0;
    clearInterval(app.dieTimer);
    function face(t) {
      chip.innerHTML = '<img alt="" src="' + Pieces.url(t, seatColor(seat), S.pieceStyle) + '"><span>' + PIECE_NAME[t] + '</span>';
    }
    var spin = ['p', 'n', 'b', 'r', 'q', 'k'];
    if (Motion.calm()) { face(app.game.die); return; }
    app.dieTimer = setInterval(function () {
      i++;
      if (i >= 7) { clearInterval(app.dieTimer); face(app.game.die || faces[faces.length - 1]); chip.classList.remove('rolling'); Sound.play('click'); return; }
      face(spin[(i * 7 + seat) % 6]);
    }, 70);
    if (faces.length > 1) setTimeout(function () { toast('Rerolled: no ' + faces.slice(0, -1).map(function (t) { return PIECE_NAME[t]; }).join(', ') + ' could move', 1500); }, 520);
  }
  function renderDie() {
    var chip = $('#dieChip');
    if (!chip) return;
    var on = variantOf() === 'dice' && !gameOver() && app.review === null && app.game.die;
    chip.classList.toggle('hidden', !on);
    if (on && !app.dieTimer) chip.innerHTML = '<img alt="" src="' + Pieces.url(app.game.die, seatColor(app.game.turn()), S.pieceStyle) + '"><span>' + PIECE_NAME[app.game.die] + '</span>';
  }

  /* ---------------- Relay / Hand & Brain ---------------- */
  function teamTurnStart(turn) {
    app.hb = null;
    if (app.setup.mode === 'relay') {
      var r = roster(turn);
      showPass(turn, relayActor(turn), 'Team ' + seatName(turn) + ' · leg ' + (teamMoves(turn) % r.length + 1) + ' of ' + r.length);
      return;
    }
    app.hb = { seat: turn, type: null };
    var roles = hbRoles(turn);
    showPass(turn, roles.brain, 'Brain for team ' + seatName(turn) + ' · name a piece, silently', function () { brainPick(turn); });
  }
  function movableTypes(seat) {
    var g = app.game, types = {};
    for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
      var p = g.pieceAt(x, y);
      if (p && p.o === seat && !types[p.t] && g.legalMovesFrom(x, y).length) types[p.t] = true;
    }
    return ['k', 'q', 'r', 'b', 'n', 'p'].filter(function (t) { return types[t]; });
  }
  function brainPick(turn) {
    if (app.screen !== 'game' || gameOver() || !app.hb || app.hb.seat !== turn || app.hb.type) return;
    var roles = hbRoles(turn);
    var body = h('div');
    body.appendChild(h('p', { class: 'muted' }, '<b>' + esc(roles.brain) + '</b>, pick the piece type <b>' + esc(roles.hand) + '</b> must move. Choose quietly, then hand over the device.'));
    var grid = h('div', { class: 'brain-grid' });
    movableTypes(turn).forEach(function (t) {
      var b = h('button', { class: 'brain-pick', 'aria-label': PIECE_NAME[t] },
        '<img alt="" src="' + Pieces.url(t, seatColor(turn), S.pieceStyle) + '"><span>' + PIECE_NAME[t] + '</span>');
      b.addEventListener('click', function () {
        app.hb.type = t;
        Sound.play('promote');
        closeModal();
        persist();
        showPass(turn, roles.hand, 'Hand for team ' + seatName(turn) + ' · move a ' + PIECE_NAME[t]);
        renderAll();
      });
      grid.appendChild(b);
    });
    body.appendChild(grid);
    if (app.game.canUndo()) body.appendChild(h('div', { class: 'btn-row' })).appendChild(h('button', { class: 'ghost', onclick: function () { app.hb = null; closeModal(); undo(); } }, 'Undo last move'));
    openModal('Brain · ' + seatName(turn), body, function () {
      setTimeout(function () { if (app.hb && app.hb.seat === turn && !app.hb.type && !isOverlayOpen()) brainPick(turn); }, 260);
    });
  }

  /* ---------------- whispers (Alliance) ---------------- */
  function partnerOf(seat) { return (seat + 2) % 4; }
  function canWhisper() {
    if (!app.game || app.setup.mode !== 'teams' || !app.setup.whispers || gameOver()) return false;
    var t = app.game.turn(), p = partnerOf(t);
    return isHuman(t) && isHuman(p) && alive(p) && app.review === null;
  }
  var WHISPERS = ['Watch your king!', 'Attack ' , 'Trade queens', 'Defend me', 'Push your pawns', 'I have a plan, hold on', 'Go for checkmate', 'Careful, it\'s a trap'];
  function openWhisper() {
    if (!canWhisper()) return;
    var from = app.game.turn(), to = partnerOf(from);
    var body = h('div');
    body.appendChild(h('p', { class: 'muted', style: 'margin-top:0' }, 'Only <b data-fg="' + seatColor(to) + '">' + esc(seatName(to)) + '</b> can open this, at the start of their turn.'));
    var input = h('input', { class: 'txt', type: 'text', maxlength: 90, placeholder: 'Write a secret note…' });
    var quick = h('div', { class: 'quick' });
    var enemies = [0, 1, 2, 3].filter(function (s) { return s % 2 !== from % 2 && alive(s); });
    WHISPERS.forEach(function (w) {
      var list = w === 'Attack ' ? enemies.map(function (e) { return 'Attack ' + seatName(e); }) : [w];
      list.forEach(function (txt) {
        quick.appendChild(h('button', { class: 'chip', onclick: function () { input.value = txt; input.focus(); } }, esc(txt)));
      });
    });
    body.appendChild(quick);
    body.appendChild(input);
    var row = h('div', { class: 'btn-row' });
    row.appendChild(h('button', { class: 'ghost', onclick: closeModal }, 'Cancel'));
    row.appendChild(h('button', { class: 'primary', onclick: function () {
      var t = input.value.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 90);
      if (!t) { input.focus(); return; }
      app.whispers[to] = { from: from, text: t };
      persist();
      closeModal();
      toast('Whisper sealed for ' + seatName(to), 1400);
      Sound.play('promote');
    } }, 'Seal it'));
    body.appendChild(row);
    openModal('Whisper to your partner', body);
    setTimeout(function () { input.focus(); }, 50);
  }
  function deliverWhisper(seat) {
    var w = app.whispers[seat];
    if (!w || gameOver()) return;
    var body = h('div', { class: 'envelope' });
    var seal = h('div', { class: 'seal' }, esc(seatName(w.from).charAt(0).toUpperCase()));
    body.appendChild(seal);
    body.appendChild(h('p', { class: 'muted', style: 'margin:0' }, 'A sealed whisper from <b data-fg="' + seatColor(w.from) + '">' + esc(seatName(w.from)) + '</b>.<br>For ' + esc(seatName(seat)) + '\'s eyes only.'));
    var msg = h('div', { class: 'msg hidden' }, '“' + esc(w.text) + '”');
    body.appendChild(msg);
    var btn = h('button', { class: 'primary big', style: 'margin-top:16px' }, 'Break the seal');
    btn.addEventListener('click', function () {
      if (msg.classList.contains('hidden')) {
        msg.classList.remove('hidden'); seal.textContent = '✉'; btn.textContent = 'Got it';
        Sound.play('click');
      } else closeModal();
    });
    body.appendChild(btn);
    delete app.whispers[seat];
    persist();
    openModal('Whisper', body);
  }

  /* ---------------- coach ---------------- */
  var PNAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king' };
  function coachOn(seat) { return isHuman(seat) && !!app.setup.players[seat].coach; }
  function coachScan(seat) {
    return {
      threats: app.game.threatsAgainst(seat),
      mate: isFour() ? null : app.game.mateThreat(seat)
    };
  }
  function sqName(xy) { return 'abcdefghijklmn'[xy[0]] + (xy[1] + 1); }
  function coachVerdict(seat, before, after) {
    if (after.mate && !before.mate) {
      return { squares: [after.mate.from, after.mate.to],
        text: 'Careful! After this move your opponent can checkmate you right away with <b>' + esc(after.mate.san) + '</b>.' };
    }
    var a = after.threats[0], maxB = before.threats.length ? before.threats[0].gain : 0;
    if (a && a.gain >= 2 && a.gain > maxB) {
      var by = isFour() ? seatName(a.attackerSeat) + '\'s ' : 'the ';
      var free = a.gain >= ({ p: 1, n: 3, b: 3, r: 5, q: 9 })[a.victim];
      return { squares: [a.from, a.to],
        text: 'Your <b>' + PNAME[a.victim] + '</b> on ' + sqName(a.to) + ' can be taken by ' + by + PNAME[a.attacker] + ' on ' + sqName(a.from) +
          (free ? ', and nothing defends it.' : '. You would lose about ' + a.gain + ' points of material.') };
    }
    return null;
  }
  function showCoach() {
    var c = app.pendingCoach;
    var seat = c.seat;
    app.threats = c.squares;
    renderBoard();
    var body = h('div');
    body.appendChild(h('div', { class: 'coach' }, '<div class="cap">🎓</div><div><p>' + c.text + '</p><p class="muted small">The danger is glowing red on the board.</p></div>'));
    var row = h('div', { class: 'btn-row' });
    var left = app.coachLeft[seat];
    row.appendChild(h('button', { class: 'ghost', onclick: function () { closeModal(); } }, 'Keep my move'));
    if (left > 0) row.appendChild(h('button', { class: 'primary', onclick: function () {
      app.coachLeft[seat]--;
      app.pendingCoach = null; app.modalClose = null;
      $('#modal').classList.add('hidden');
      app.threats = null;
      app.game.undo();
      app.finished = gameOver();
      app.lastMover = null;
      persist();
      renderAll();
      afterTurnChange(true);
      toast('Taken back · ' + app.coachLeft[seat] + ' left', 1300);
    } }, 'Take it back (' + left + ' left)'));
    body.appendChild(row);
    openModal('Coach · ' + seatName(seat), body, function () {
      app.pendingCoach = null; app.threats = null;
      renderBoard();
      afterTurnChange(false);
    });
  }

  /* ---------------- fog of war ---------------- */
  var FWD4 = [[0, 1], [1, 0], [0, -1], [-1, 0]];
  function fogSeats() {
    if (!app.setup || !app.setup.fog || gameOver() || app.review !== null) return null;
    var humans = humanSeats();
    if (!humans.length) return null;
    var t = app.game.turn(), v;
    if (isHuman(t)) v = t;
    else if (humans.length === 1) v = humans[0];
    else if (app.lastMover !== null && isHuman(app.lastMover)) v = app.lastMover;
    else v = humans[0];
    var seats = [v];
    if (app.setup.mode === 'teams') seats.push(partnerOf(v));
    return seats;
  }
  function fogVision(seats) {
    var g = app.game;
    return Insight.vision({ size: g.size, isValid: function (x, y) { return g.isValid(x, y); }, pieceAt: function (x, y) { return g.pieceAt(x, y); } },
      seats, function (s) { return isFour() ? FWD4[s] : (s === 0 ? [0, 1] : [0, -1]); });
  }

  /* ---------------- moves ---------------- */
  function hbBlocked(p) {
    if (!app.hb || !app.hb.type || p.t === app.hb.type) return false;
    toast('The Brain said: ' + PIECE_NAME[app.hb.type], 1100);
    return true;
  }
  function placeDuck(sq) {
    var g = app.game, rec = g.placeDuck(sq[0], sq[1]);
    if (!rec) return false;
    app.selected = null; app.targets = []; app.hint = null;
    Sound.play('move');
    afterMove();
    return true;
  }
  function onPress(sq) {
    if (app.review !== null) { exitReview(); return false; }
    if (gameOver() || app.passOpen) return false;
    var turn = app.game.turn();
    if (!isHuman(turn)) return false;
    Sound.unlock();
    if (isDuck() && app.game.phase === 'duck') {
      if (!placeDuck(sq)) Sound.play('illegal');
      return false;
    }
    if (app.selected && app.targets.some(function (t) { return t.to[0] === sq[0] && t.to[1] === sq[1]; })) {
      tryMove(app.selected, sq);
      return false;
    }
    var p = app.game.pieceAt(sq[0], sq[1]);
    if (p && !p.dead && p.o === turn) {
      if (hbBlocked(p)) return false;
      app.selected = sq;
      app.targets = app.game.legalMovesFrom(sq[0], sq[1]);
      renderBoard();
      return true;
    }
    if (app.selected) { app.selected = null; app.targets = []; renderBoard(); }
    return false;
  }

  function onDrop(from, to) {
    if (gameOver() || app.passOpen || app.review !== null) return false;
    var fp = app.game.pieceAt(from[0], from[1]);
    if (fp && hbBlocked(fp)) return false;
    var targets = app.game.legalMovesFrom(from[0], from[1]);
    var ok = targets.some(function (t) { return t.to[0] === to[0] && t.to[1] === to[1]; });
    if (!ok) { Sound.play('illegal'); return false; }
    app.animNext = 'none';
    tryMove(from, to);
    return true;
  }

  function tryMove(from, to) {
    var t = app.game.legalMovesFrom(from[0], from[1]).filter(function (m) { return m.to[0] === to[0] && m.to[1] === to[1]; })[0];
    if (!t) return;
    if (t.promo) {
      showPromo(app.game.turn(), function (type) { commitMove(from, to, type); });
    } else commitMove(from, to, null);
  }

  function commitMove(from, to, promo) {
    var g = app.game;
    var mover = g.turn();
    var piece = g.pieceAt(from[0], from[1]);
    var coachBefore = coachOn(mover) && !isDuck() ? coachScan(mover) : null;
    var rec = g.move(from, to, promo);
    if (!rec) { Sound.play('illegal'); return; }
    app.lastMover = mover;
    app.hb = null;
    // animation
    if (app.animNext === 'none') app.animNext = null;
    else {
      var anim = { from: from, to: to };
      if (rec.castle && typeof rec.castle === 'object') anim.rook = rec.castle;
      else if (variantOf() === 'chess960' && rec.castle) anim = null;
      else if (piece && piece.t === 'k' && !isFour() && Math.abs(to[0] - from[0]) === 2) {
        var y = from[1], ks = to[0] > from[0];
        anim.rook = { from: [ks ? 7 : 0, y], to: [ks ? 5 : 3, y] };
      }
      app.animNext = anim;
    }
    if (app.clocks && app.inc) app.clocks[mover] += app.inc;
    app.selected = null; app.targets = []; app.hint = null;
    playMoveSounds(rec, piece);
    announceEvents(rec);
    if (isDuck() && g.phase === 'duck') {
      // second half of the turn: the duck
      if (!isHuman(mover)) {
        var token = app.botToken, d = app.botDuck;
        renderAll();
        setTimeout(function () {
          if (token !== app.botToken || g.phase !== 'duck') return;
          if (!d || !g.placeDuck(d[0], d[1])) { var ts = g.duckTargets(); d = ts[Math.floor(Math.random() * ts.length)]; g.placeDuck(d[0], d[1]); }
          Sound.play('move');
          afterMove();
        }, 420);
        return;
      }
      app.targets = g.duckTargets().map(function (t) { return { to: t }; });
      persist();
      renderAll();
      return;
    }
    if (coachBefore && !g.isOver()) {
      var verdict = coachVerdict(mover, coachBefore, coachScan(mover));
      if (verdict) { verdict.seat = mover; app.pendingCoach = verdict; }
    }
    afterMove();
  }

  function playMoveSounds(rec, piece) {
    var mate = rec.events.some(function (e) { return e.type === 'mate'; });
    if (/^O-O/.test(rec.san)) Sound.play('castle');
    else if (rec.captured) Sound.play('capture');
    else Sound.play('move');
    if (rec.promo || /=/.test(rec.san)) setTimeout(function () { Sound.play('promote'); }, 120);
    if (mate) setTimeout(function () { Sound.play('eliminate'); }, 150);
    else if (rec.check) setTimeout(function () { Sound.play('check'); }, 90);
  }

  function announceEvents(rec) {
    var msgs = [];
    (rec.events || []).forEach(function (e) {
      if (!isFour()) return;
      var n = seatName(e.seat);
      if (e.type === 'mate') msgs.push(n + ' is checkmated');
      else if (e.type === 'stalemate') msgs.push(n + ' is stalemated');
      else if (e.type === 'timeout') msgs.push(n + ' ran out of time');
      else if (e.type === 'resign') msgs.push(n + ' resigned');
    });
    if (msgs.length && !gameOver()) { toast(msgs.join(' · '), 2200); Sound.play('eliminate'); }
    else if (rec.check && !gameOver() && variantOf() === 'threecheck') toast('Check ' + app.game.checksBy(rec.seat) + ' of 3', 1000);
    else if (rec.check && !gameOver()) toast('Check!', 800);
  }

  function afterMove() {
    persist();
    if (gameOver()) { app.pendingCoach = null; renderAll(); endGame(); return; }
    if (app.pendingCoach) { renderAll(); setTimeout(showCoach, 260); return; }
    afterTurnChange(false);
  }

  /* ---------------- bots ---------------- */
  function cancelBot() {
    app.botToken++; clearTimeout(app.botTimer);
    if (app.axWorker && app.axBusy) { app.axWorker.terminate(); app.axWorker = null; app.axBusy = false; }
  }

  // sharma aureon elion and Stockfish know the standard rules only; other variants fall back to Master.
  function standardRules() {
    var v = variantOf();
    return !isFour() && (v === 'standard' || v === 'armageddon');
  }
  // Ask sharma aureon elion or Stockfish for a move. With a game clock each budgets its own time.
  function engineMove(bot, done) {
    var g = app.game, alg = function (p) { return 'abcdefgh'[p[0]] + (p[1] + 1); };
    var job = {
      id: app.botToken, bot: bot, startFen: g.startFen, timeMs: 1500,
      moves: g.history.filter(function (h) { return !h.meta; }).map(function (h) { return alg(h.from) + alg(h.to) + (h.promo || ''); })
    };
    var seat = g.turn();
    if (app.clocks) {
      delete job.timeMs;
      job.clockMs = app.clocks[seat]; job.incMs = 0;
      job.clock = { w: Math.round(app.clocks[0]), b: Math.round(app.clocks[1]), inc: 0 };
    }
    function finish(res) {
      app.axBusy = app.sfBusy = false;
      var m = res && res.move;
      done(m ? { from: [m.charCodeAt(0) - 97, +m[1] - 1], to: [m.charCodeAt(2) - 97, +m[3] - 1], promo: m[4] || null } : g.bestMove(4));
    }
    if (bot.indexOf('sf-') === 0) {
      function failed() { stopStockfish(); toast('Stockfish could not start; Aurum Master moved instead', 2500); finish(null); }
      try {
        if (!app.sfWorker) {
          app.sfWorker = new Worker('js/vendor/stockfish/stockfish-19-lite-single.js');
          app.sfWorker.onmessage = function (ev) { app.sf.line(ev.data); };
          app.sf = window.UCI.create(function (line) { app.sfWorker.postMessage(line); });
        }
      } catch (e) { failed(); return; }
      app.sfBusy = true;
      app.sfWorker.onerror = failed;
      app.sf.think(job, finish);
      return;
    }
    function inline() { finish(window.AurumBots.create().think(job)); }
    try {
      if (!app.axWorker) app.axWorker = new Worker('js/axrlen-worker.js');
    } catch (e) { inline(); return; } // opened from a file: no workers
    app.axBusy = true;
    app.axWorker.onmessage = function (ev) { if (ev.data.id === job.id) finish(ev.data.result); };
    app.axWorker.onerror = function () { app.axWorker = null; inline(); };
    app.axWorker.postMessage(job);
  }
  function scheduleBot() {
    cancelBot();
    var token = app.botToken;
    var seat = app.game.turn();
    var bot = BOT_ID[ctrl(seat)] || 'aurum2';
    var level = +bot.replace('aurum', '') || 4; // the four-player games use bot1 and bot2
    setStatus(seatName(seat) + ' is thinking…', seat);
    app.botTimer = setTimeout(function () {
      if (token !== app.botToken || gameOver() || app.game.turn() !== seat || app.review !== null) return;
      if (app.passOpen || isOverlayOpen()) { scheduleBot(); return; }
      var t0 = Date.now();
      function play(m) {
        var wait = Math.max(0, (isFour() ? 380 : 450) - (Date.now() - t0));
        setTimeout(function () {
          if (token !== app.botToken || !m || gameOver()) return;
          app.botDuck = m.duck || null;
          commitMove(m.from, m.to, m.promo);
        }, wait);
      }
      if (isFour()) play(app.game.botMove(level));
      else if (bot.indexOf('aurum') !== 0 && standardRules()) engineMove(bot, play);
      else play(app.game.bestMove(level));
    }, 60);
  }

  /* ---------------- clocks ---------------- */
  function startClock() {
    clearInterval(app.clockTimer);
    app.lastTick = performance.now();
    if (!app.clocks) return;
    app.clockTimer = setInterval(tick, 100);
  }
  function clocksPaused() {
    return app.paused || app.passOpen || isOverlayOpen() || document.hidden || app.screen !== 'game' || app.review !== null;
  }
  function tick() {
    var now = performance.now();
    var dt = now - app.lastTick;
    app.lastTick = now;
    if (!app.clocks || gameOver() || clocksPaused()) return;
    var t = app.game.turn();
    var before = app.clocks[t];
    app.clocks[t] = Math.max(0, app.clocks[t] - dt);
    if (before > 10000 && app.clocks[t] <= 10000 && isHuman(t)) Sound.play('tick');
    if (app.clocks[t] <= 0) {
      cancelBot();
      var rec = app.game.forfeit(t, 'timeout');
      app.lastMover = t;
      if (rec) { toast(seatName(t) + ' ran out of time', 1800); Sound.play('eliminate'); }
      afterMove();
    }
    updateClocks();
  }
  function fmtClock(ms) {
    if (ms <= 0) return '0:00';
    var s = ms / 1000;
    if (s < 10) return '0:0' + s.toFixed(1);
    var m = Math.floor(s / 60), sec = Math.floor(s % 60);
    if (m >= 60) return Math.floor(m / 60) + ':' + ('0' + (m % 60)).slice(-2) + ':' + ('0' + sec).slice(-2);
    return m + ':' + ('0' + sec).slice(-2);
  }
  function updateClocks() {
    if (!app.clocks) return;
    $$('.seat-tag .clock').forEach(function (el) {
      var s = +el.dataset.seat;
      el.textContent = fmtClock(app.clocks[s]);
      el.classList.toggle('low', app.clocks[s] < 20000);
    });
  }

  /* ---------------- end of game ---------------- */
  function resultText(r) {
    if (!r) return '';
    if (r.draw) return 'Draw';
    var names = r.winners.map(seatName);
    if (app.setup.mode === 'teams') return names.join(' & ') + ' win';
    if (names.length > 1) return names.join(' & ') + ' share the win';
    return names[0] + ' wins';
  }

  function endGame() {
    cancelBot();
    if (app.finished) return;
    app.finished = true;
    var r = gameResult();
    var mode = app.setup.mode;
    // stats for named humans
    app.setup.players.forEach(function (p, i) {
      if (p.ctrl !== 'human') return;
      var outcome = r.draw ? 'draw' : r.winners.indexOf(i) >= 0 ? 'win' : 'loss';
      if (isTeamMode()) { roster(i).forEach(function (nm) { Store.recordResult(nm, mode, outcome); }); return; }
      Store.recordResult(p.name, mode, outcome, isFour() && mode === 'ffa' ? { points: app.game.state.score[i] } : null);
    });
    var hs = [];
    if (!isTeamMode()) app.setup.players.forEach(function (p, i) { if (p.ctrl === 'human') hs.push(i); });
    for (var a1 = 0; a1 < hs.length; a1++) for (var b1 = a1 + 1; b1 < hs.length; b1++) {
      var si = hs[a1], sj = hs[b1];
      if (r.draw) { Store.recordRivalry(seatName(si), seatName(sj), 'draw'); continue; }
      if (mode === 'teams' && si % 2 === sj % 2) continue; // partners
      var wi = r.winners.indexOf(si) >= 0, wj = r.winners.indexOf(sj) >= 0;
      if (wi && !wj) Store.recordRivalry(seatName(si), seatName(sj), 'a');
      else if (wj && !wi) Store.recordRivalry(seatName(si), seatName(sj), 'b');
    }
    app.story = gameStory();
    if (app.setup.tourney) recordTourneyResult(r);
    Store.addToArchive({
      date: Date.now(), mode: mode, story: app.story,
      players: app.setup.players.map(function (p) { return { name: p.name, ctrl: p.ctrl, color: p.color }; }),
      result: resultText(r) + ' · ' + r.reason,
      score: isFour() ? app.game.state.score.slice() : null,
      setup: app.setup,
      save: app.game.serialize(),
      plies: app.game.plyCount()
    });
    persist();
    Sound.play('end');
    var humanWon = !r.draw && r.winners.some(function (w) { return isHuman(w); });
    if (humanWon || humanSeats().length === 0 || (!r.draw && app.setup.players.every(function (p) { return p.ctrl === 'human'; }))) confetti();
    if (app.onGameEnd) { var cb = app.onGameEnd; app.onGameEnd = null; setTimeout(function () { cb(r); }, 650); return; }
    setTimeout(showResult, 650);
  }

  function movesLabel() {
    var n = app.game.history.filter(function (x) { return !x.meta; }).length;
    if (!isFour()) n = Math.ceil(n / 2);
    return n + (n === 1 ? ' move' : ' moves');
  }

  function gameStory() {
    return Insight.story({
      kind: isFour() ? 'four' : 'classic', mode: app.setup.mode, history: app.game.history,
      names: app.setup.players.map(function (p, i) { return seatName(i); }),
      result: gameResult(), scores: isFour() ? app.game.state.score : null
    });
  }
  function storyEl(lines) {
    var d = h('div', { class: 'story' });
    d.appendChild(h('h4', {}, 'The story of the game'));
    lines.forEach(function (l) { d.appendChild(h('p', {}, esc(l))); });
    return d;
  }

  function showResult() {
    var r = gameResult();
    if (!r) return;
    var body = h('div');
    var crownColor = r.draw ? '#d9a94e' : seatColor(r.winners[0]);
    body.appendChild(h('div', { class: 'result-hero' },
      '<div class="crown"><img alt="" class="crown-img" src="' + Pieces.url('k', crownColor, S.pieceStyle) + '"></div>' +
      '<h2>' + esc(resultText(r)) + '</h2><p>by ' + esc(r.reason) + ' · ' + movesLabel() + '</p>'));
    if (isFour()) {
      var rows = [0, 1, 2, 3].map(function (i) { return i; });
      if (app.setup.mode === 'ffa') rows.sort(function (a, b) { return app.game.state.score[b] - app.game.state.score[a]; });
      var t = '<table class="table"><tr><th>Player</th><th>' + (app.setup.mode === 'teams' ? 'Team' : 'Status') + '</th><th class="num">' + (app.setup.mode === 'ffa' ? 'Points' : '') + '</th></tr>';
      rows.forEach(function (i) {
        var st = outLabel(app.game.state.out[i]) || 'standing';
        t += '<tr><td><span class="swatch-dot inline" data-bg="' + seatColor(i) + '"></span>' + esc(seatName(i)) + '</td><td>' +
          (app.setup.mode === 'teams' ? (i % 2 ? 'Moon' : 'Sun') : esc(st)) + '</td><td class="num">' + (app.setup.mode === 'ffa' ? app.game.state.score[i] : '') + '</td></tr>';
      });
      body.appendChild(h('div', {}, t + '</table>'));
    }
    body.appendChild(storyEl(app.story || gameStory()));
    var hsr = humanSeats().length ? app.setup.players.map(function (p, i) { return i; }).filter(isHuman) : [];
    for (var ia = 0; ia < hsr.length; ia++) for (var ib = ia + 1; ib < hsr.length; ib++) {
      if (app.setup.mode === 'teams' && hsr[ia] % 2 === hsr[ib] % 2) continue;
      var rv = Store.rivalry(seatName(hsr[ia]), seatName(hsr[ib]));
      if (rv) body.appendChild(h('div', { class: 'rivalry' }, '⚔ <span>' + esc(Store.rivalryText(rv)) + '</span>'));
    }
    var row = h('div', { class: 'btn-row' });
    if (app.setup.tourney) {
      if (app.tourneyNote) body.insertBefore(h('div', { class: 'rivalry' }, '🏆 <span>' + esc(app.tourneyNote) + '</span>'), body.children[1] || null);
      row.appendChild(h('button', { class: 'primary', onclick: function () { closeModal(); openTourney(); } }, 'Tournament standings'));
      row.appendChild(h('button', { class: 'ghost', onclick: function () { closeModal(); enterReview(0); } }, 'Replay game'));
      body.appendChild(row);
      openModal('Game over', body);
      return;
    }
    row.appendChild(h('button', { class: 'primary', onclick: function () { closeModal(); rematch(false); } }, 'Rematch'));
    if (!isFour()) row.appendChild(h('button', { class: 'ghost', onclick: function () { closeModal(); rematch(true); } }, 'Swap sides'));
    else row.appendChild(h('button', { class: 'ghost', onclick: function () { closeModal(); rematch(true); } }, 'Rotate seats'));
    body.appendChild(row);
    var row2 = h('div', { class: 'btn-row' });
    row2.appendChild(h('button', { class: 'ghost', onclick: function () { closeModal(); enterReview(0); } }, 'Replay game'));
    row2.appendChild(h('button', { class: 'ghost', onclick: function () { closeModal(); exportGame(); } }, 'Export'));
    row2.appendChild(h('button', { class: 'ghost', onclick: function () { closeModal(); goHome(); } }, 'Home'));
    body.appendChild(row2);
    openModal('Game over', body);
  }

  function rematch(rotate) {
    var s = JSON.parse(JSON.stringify(app.setup));
    if (rotate) {
      if (s.players.length === 2) s.players.reverse();
      else s.players.unshift(s.players.pop());
      // colours stay with the seat, names/controllers move
      var cols = app.setup.players.map(function (p) { return p.color; });
      s.players.forEach(function (p, i) { p.color = cols[i]; });
    }
    Store.saveSetup(s.mode, s);
    newGame(s);
  }

  /* ---------------- resign / draw / undo / hint ---------------- */
  function actingSeat() {
    var t = app.game.turn();
    if (isHuman(t)) return t;
    var hs = humanSeats();
    return hs.length ? hs[0] : t;
  }

  function resign() {
    if (gameOver()) return;
    var seat = actingSeat();
    confirmDialog('Resign?', esc(seatName(seat)) + ' will ' + (isFour() && app.setup.mode === 'ffa' ? 'leave the game. Their pieces turn grey.' : 'lose the game.'), 'Resign', function () {
      cancelBot();
      app.lastMover = seat;
      var rec = app.game.forfeit(seat, 'resign');
      if (rec) announceEvents(rec);
      afterMove();
    });
  }

  function offerDraw() {
    if (gameOver()) return;
    var others = humanSeats().length > 1 ? 'Do all players agree to a draw?' : 'End the game as a draw?';
    if (humanSeats().length === 1 && !isFour()) {
      // the computer accepts only if it is not clearly winning
      var bot = 1 - humanSeats()[0];
      var bal = materialBalance();
      var botAdv = bot === 0 ? bal : -bal;
      if (botAdv > 1) { toast('The computer declines', 1400); return; }
    }
    confirmDialog('Draw', others, 'Agree draw', function () {
      cancelBot();
      app.game.agreeDraw();
      afterMove();
    });
  }

  function undo() {
    if (!app.game || !app.game.canUndo()) return;
    if (app.review !== null) exitReview();
    cancelBot();
    hidePass();
    app.game.undo();
    // with computer players, step back to the last human turn
    var guard = 0;
    while (humanSeats().length && !isHuman(app.game.turn()) && app.game.canUndo() && guard++ < 8) app.game.undo();
    if (!humanSeats().length && app.game.canUndo() && guard === 0) { /* bots only: one ply */ }
    app.finished = gameOver();
    app.selected = null; app.targets = []; app.hint = null; app.animNext = null;
    app.lastMover = null; app.hb = null;
    Sound.play('click');
    persist();
    renderAll();
    if (!gameOver()) afterTurnChange(true);
  }

  function hint() {
    if (gameOver() || !isHuman(app.game.turn())) return;
    setStatus('Looking for a good move…', app.game.turn());
    setTimeout(function () {
      var m = isFour() ? app.game.botMove(2) : app.game.bestMove(3, 900);
      if (!m) return;
      app.hint = { from: m.from, to: m.to };
      renderAll();
      setTimeout(function () { app.hint = null; renderBoard(); }, 2600);
    }, 30);
  }

  function materialBalance() {
    var bal = 0;
    for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
      var p = app.game.pieceAt(x, y);
      if (p) bal += (p.o === 0 ? 1 : -1) * VALUE[p.t];
    }
    return bal;
  }

  /* ---------------- review ---------------- */
  function enterReview(ply) {
    var n = app.game.plyCount();
    ply = Math.max(0, Math.min(n, ply));
    if (ply === n && app.finished === false) { exitReview(); return; }
    app.review = ply;
    app.selected = null; app.targets = [];
    renderAll();
  }
  function exitReview() {
    app.review = null;
    renderAll();
  }
  function stepReview(d) {
    var n = app.game.plyCount();
    var cur = app.review === null ? n : app.review;
    var next = Math.max(0, Math.min(n, cur + d));
    if (next === n) { app.review = gameOver() ? n : null; renderAll(); return; }
    app.review = next;
    var rec = app.game.history[next];
    renderAll();
    if (rec && d > 0) Sound.play(rec.captured ? 'capture' : 'move');
  }

  /* ================================================================== */
  /*  Rendering                                                          */
  /* ================================================================== */
  function pieceAngleFn() {
    var m = modeOf(), r = app.board.r;
    return function (o) {
      if (!S.tableMode) return 0;
      return (((m.homeRot[o] - r) % 4) + 4) % 4 * 90;
    };
  }

  function boardView() {
    var g = app.game, turn = g.turn();
    var v = {
      pieceUrl: function (t, o, dead) { return t === 'd' ? Pieces.url('d') : Pieces.url(t, seatColor(o), S.pieceStyle, dead); },
      pieceAngle: pieceAngleFn(),
      showLegal: S.showLegal,
      showLastMove: S.showLastMove,
      animMs: S.animations ? S.animSpeed : 0
    };
    if (app.review !== null && app.review < g.plyCount()) {
      if (isFour()) {
        var st = g.stateAt(app.review);
        v.pieceAt = function (x, y) { var p = st.board[y * 14 + x]; return p ? { t: p.t, o: p.o, dead: !!p.d } : null; };
        v.lastMove = st.lastMove;
        v.checks = [];
      } else {
        var cv = g.viewAt(app.review);
        v.pieceAt = cv.pieceAt; v.lastMove = cv.lastMove; v.checks = cv.checks;
      }
      return v;
    }
    v.pieceAt = function (x, y) { return g.pieceAt(x, y); };
    v.marks = variantMarks();
    v.lastMove = isFour() ? g.state.lastMove : g.lastMove();
    v.checks = g.kingInCheck();
    v.selected = app.selected;
    v.targets = app.targets;
    v.hint = app.hint;
    v.threats = app.threats;
    var fs = fogSeats();
    if (fs) {
      var vis = fogVision(fs);
      v.fog = vis.visible;
      v.hidePiece = function (x, y, p) { return !p.dead && fs.indexOf(p.o) < 0 && !vis.visible(x, y); };
      if (v.lastMove && !(vis.visible(v.lastMove.to[0], v.lastMove.to[1]) || fs.indexOf(app.game.pieceAt(v.lastMove.to[0], v.lastMove.to[1]) ? app.game.pieceAt(v.lastMove.to[0], v.lastMove.to[1]).o : -1) >= 0)) v.lastMove = null;
      v.checks = v.checks.filter(function (k) { return vis.visible(k[0], k[1]); });
    }
    v.movable = function (p) {
      return !gameOver() && p.o === turn && isHuman(turn) && app.review === null && !(isDuck() && g.phase === 'duck') &&
        !(app.hb && app.hb.type && p.t !== app.hb.type) && !(variantOf() === 'dice' && g.die && p.t !== g.die);
    };
    if (app.animNext && app.animNext !== 'none') { v.animate = app.animNext; }
    app.animNext = null;
    return v;
  }

  // Extra square highlights for variants: the hill, the duck's next home, the Brain's piece type.
  function variantMarks() {
    var g = app.game, out = [];
    if (variantOf() === 'koth') Object.keys(ClassicGame.HILL).forEach(function (k) { out.push([[k.charCodeAt(0) - 97, +k[1] - 1], 'hill']); });
    if (isDuck() && g.phase === 'duck' && isHuman(g.turn())) out.push([g.lastMove().to, 'duck-from']);
    var only = app.hb && app.hb.type ? app.hb.type : variantOf() === 'dice' && g.die ? g.die : null;
    if (only && !gameOver() && isHuman(g.turn())) {
      for (var y = 0; y < 8; y++) for (var x = 0; x < 8; x++) {
        var p = g.pieceAt(x, y);
        if (p && p.o === g.turn() && p.t === only && g.legalMovesFrom(x, y).length) out.push([[x, y], 'pick']);
      }
    }
    return out;
  }

  function renderBoard() { app.board.render(boardView()); }

  function renderAll() {
    renderBoard();
    renderTags();
    renderMoves();
    renderScoreboard();
    renderVariantBar();
    renderDie();
    updateStatus();
    updateButtons();
  }
  function renderVariantBar() {
    var vb = $('#variantBar');
    if (!vb) return;
    var v = variantOf(), mode = app.setup.mode, html = '';
    if (isTeamMode()) {
      html = '<b>' + esc(modeOf().title) + '</b>' + [0, 1].map(function (s) {
        return '<span class="vb-team"><span class="swatch-dot sm" data-bg="' + seatColor(s) + '"></span>' + roster(s).map(esc).join(' · ') + '</span>';
      }).join('');
    } else if (mode === 'classic' && v !== 'standard') {
      var info = (VARIANT_INFO[v] || '').replace(/^[^—]*— /, '');
      html = '<b>' + esc(variantLabel(v)) + '</b><span>' + esc(info.charAt(0).toUpperCase() + info.slice(1)) + '</span>';
    }
    vb.innerHTML = html;
    paint(vb);
    vb.classList.toggle('hidden', !html);
  }

  function setStatus(text, seat) {
    var st = $('#statusText');
    if (st.textContent !== text) {
      st.textContent = text;
      st.classList.toggle('swap', false); void st.offsetWidth; st.classList.add('swap');
    }
    var d = $('#turnDot');
    if (seat === null || seat === undefined) { d.style.background = 'transparent'; d.style.color = 'transparent'; }
    else { d.style.background = seatColor(seat); d.style.color = seatColor(seat); }
  }

  function updateStatus() {
    var g = app.game;
    if (app.review !== null && app.review < g.plyCount()) {
      setStatus('Replay · move ' + app.review + ' of ' + g.plyCount(), null);
      return;
    }
    if (gameOver()) {
      var r = gameResult();
      setStatus(resultText(r) + ' · ' + r.reason, r.draw ? null : r.winners[0]);
      return;
    }
    var t = g.turn();
    var inCheck = g.kingInCheck().some(function (k) { var p = g.pieceAt(k[0], k[1]); return p && p.o === t; });
    if (isDuck() && g.phase === 'duck') { setStatus(seatName(t) + ' · now move the duck', t); return; }
    if (isTeamMode() && isHuman(t)) {
      var who = actorName(t);
      if (app.setup.mode === 'handbrain') {
        setStatus(app.hb && app.hb.type ? who + ' (Hand) · move a ' + PIECE_NAME[app.hb.type] : who + ' (Brain) is choosing…', t);
      } else setStatus(who + ' for ' + seatName(t) + ' to move' + (inCheck ? ' · check!' : ''), t);
      return;
    }
    var extra = variantOf() === 'dice' && g.die ? ' · must move a ' + PIECE_NAME[g.die] : '';
    setStatus(seatName(t) + (isHuman(t) ? ' to move' : ' is thinking…') + extra + (inCheck ? (isDuck() ? ' · king in danger!' : ' · check!') : ''), t);
  }

  function updateButtons() {
    var g = app.game, over = gameOver();
    $('#gUndo').disabled = !g.canUndo();
    $('#gHint').disabled = over || !isHuman(g.turn()) || (isDuck() && g.phase === 'duck') || (app.setup.mode === 'handbrain' && !(app.hb && app.hb.type));
    $('#gDraw').disabled = over;
    $('#gResign').disabled = over || !humanSeats().length;
    $('#gWhisper').classList.toggle('hidden', !(app.setup.mode === 'teams' && app.setup.whispers));
    $('#gWhisper').disabled = !canWhisper();
    var n = g.plyCount(), cur = app.review === null ? n : app.review;
    $('#rvFirst').disabled = $('#rvPrev').disabled = cur <= 0;
    $('#rvNext').disabled = $('#rvLast').disabled = cur >= n;
  }

  function capturedBy(seat) {
    var hist = app.game.history.slice(0, app.review === null ? undefined : app.review);
    return hist.filter(function (r) { return r.seat === seat && r.captured && !r.captured.dead; }).map(function (r) { return r.captured; });
  }

  function renderTags() {
    var wrap = $('#seatTags');
    wrap.innerHTML = '';
    var g = app.game, m = modeOf(), r = app.board.r;
    var turn = g.turn(), over = gameOver();
    var sides = ['c-bl', 'c-tl', 'c-tr', 'c-br'];
    for (var s = 0; s < seatCount(); s++) {
      var tag = h('div', { class: 'seat-tag' });
      var side = (((m.homeRot[s] - r) % 4) + 4) % 4;
      if (isFour()) {
        tag.classList.add(sides[side]);
        if (S.tableMode) tag.style.transform = 'rotate(' + side * 90 + 'deg)';
      } else {
        tag.classList.add(side === 0 ? 'bottom' : 'top');
        if (S.tableMode && side === 2) tag.classList.add('flipped');
      }
      if (!over && s === turn && app.review === null) tag.classList.add('active');
      var out = isFour() && !g.state.alive[s];
      if (out) tag.classList.add('out');
      var who = '<div class="who"><span class="swatch-dot" data-bg="' + seatColor(s) + '"></span><span class="nm">' +
        Flags.html(seatName(s)) + esc(seatName(s)) + (isTeamMode() && isHuman(s) && s === turn && !over ? ' <small>· ' + esc(actorName(s)) + '</small>' : '') +
        (isHuman(s) ? '' : '<i class="ic ic-bot" title="Computer"></i>') + '</span></div>';
      var meta = '';
      if (isFour()) {
        var info = out ? esc(outLabel(g.state.out[s])) : app.setup.mode === 'ffa' ? '<span class="pts">' + g.state.score[s] + ' pts</span>' : '<span class="badge">' + (s % 2 ? 'Moon' : 'Sun') + '</span>';
        meta = '<div class="meta"><span>' + info + '</span>' + (app.clocks ? '<span class="clock" data-seat="' + s + '"></span>' : '') + '</div>';
      } else {
        var caps = capturedBy(s);
        var order = { q: 0, r: 1, b: 2, n: 3, p: 4 };
        caps.sort(function (a, b) { return order[a.t] - order[b.t]; });
        var bal = materialBalance();
        var adv = s === 0 ? bal : -bal;
        var capsHtml = caps.map(function (c) { return '<img alt="" src="' + Pieces.url(c.t, seatColor(c.o), S.pieceStyle) + '">'; }).join('') +
          (adv > 0 ? '<b>+' + adv + '</b>' : '');
        if (variantOf() === 'threecheck') {
          var ck = g.checksBy(s);
          capsHtml = '<span class="checks" title="Checks given">' + [0, 1, 2].map(function (k) { return '<i class="' + (k < ck ? 'on' : '') + '"></i>'; }).join('') + '</span>' + capsHtml;
        }
        if (variantOf() === 'armageddon' && s === 1) capsHtml = '<span class="badge">draw odds</span>' + capsHtml;
        meta = '<div class="meta"><span class="caps">' + capsHtml + '</span>' + (app.clocks ? '<span class="clock" data-seat="' + s + '"></span>' : '') + '</div>';
      }
      tag.innerHTML = who + meta;
      paint(tag);
      wrap.appendChild(tag);
    }
    updateClocks();
  }

  function renderScoreboard() {
    var sb = $('#scoreboard');
    sb.innerHTML = '';
    if (!isFour()) return;
    var g = app.game;
    for (var s = 0; s < 4; s++) {
      var out = !g.state.alive[s];
      var right = app.setup.mode === 'ffa' ? g.state.score[s] : (s % 2 ? 'Moon' : 'Sun');
      sb.appendChild(h('div', { class: 'score-row' + (out ? ' out' : '') },
        '<span class="swatch-dot sm" data-bg="' + seatColor(s) + '"></span>' +
        '<span>' + Flags.html(seatName(s)) + esc(seatName(s)) + (out ? ' · ' + esc(outLabel(g.state.out[s])) : '') + '</span><b>' + right + '</b>'));
    }
  }

  function renderMoves() {
    var ol = $('#moveList');
    ol.innerHTML = '';
    var hist = app.game.history;
    var cur = (app.review === null ? hist.length : app.review) - 1;
    var fogged = fogSeats();
    function cell(rec, i) {
      var c = h('li', { class: 'mv' + (i === cur ? ' cur' : '') });
      var label = fogged && fogged.indexOf(rec.seat) < 0 && !rec.meta ? '•••' : rec.san;
      c.innerHTML = (isFour() ? '<i data-bg="' + seatColor(rec.seat) + '"></i>' : '') + esc(label);
      paint(c);
      c.addEventListener('click', function () { enterReview(i + 1); });
      return c;
    }
    if (!isFour()) {
      var startBlack = app.game.startFen && / b /.test(app.game.startFen);
      var num = 1, i = 0;
      if (startBlack && hist.length) {
        ol.appendChild(h('li', { class: 'num' }, '1.'));
        ol.appendChild(h('li', { class: 'mv' }, '…'));
        ol.appendChild(cell(hist[0], 0));
        i = 1; num = 2;
      }
      for (; i < hist.length; i += 2, num++) {
        ol.appendChild(h('li', { class: 'num' }, num + '.'));
        ol.appendChild(cell(hist[i], i));
        if (hist[i + 1]) ol.appendChild(cell(hist[i + 1], i + 1));
        else ol.appendChild(h('li'));
      }
    } else {
      var round = 0, col = 4, prev = 99;
      hist.forEach(function (rec, idx) {
        if (rec.seat <= prev) {
          // fill remainder of previous row
          if (round > 0) for (var k = col; k < 4; k++) ol.appendChild(h('li'));
          round++;
          ol.appendChild(h('li', { class: 'num' }, round + '.'));
          col = 0;
        }
        for (; col < rec.seat; col++) ol.appendChild(h('li'));
        ol.appendChild(cell(rec, idx));
        col = rec.seat + 1;
        prev = rec.seat;
      });
    }
    var curEl = ol.querySelector('.cur');
    if (app.review === null) ol.scrollTop = ol.scrollHeight;
    else if (curEl) curEl.scrollIntoView({ block: 'nearest' });
  }

  /* ================================================================== */
  /*  Overlays                                                           */
  /* ================================================================== */
  function isOverlayOpen() {
    return !$('#modal').classList.contains('hidden') || !$('#promo').classList.contains('hidden');
  }

  function openModal(title, bodyEl, onClose) {
    $('#modalTitle').textContent = title;
    var b = $('#modalBody');
    b.innerHTML = '';
    if (typeof bodyEl === 'string') { b.innerHTML = bodyEl; paint(b); } else b.appendChild(bodyEl);
    clearTimeout(app.modalHideT);
    $('#modal').classList.toggle('hidden', false);
    $('#modal').classList.toggle('closing', false);
    $('#modalBody').scrollTop = 0;
    app.modalClose = onClose || null;
  }
  function closeModal() {
    var m = $('#modal');
    var cb = app.modalClose; app.modalClose = null;
    if (Motion.calm()) m.classList.add('hidden');
    else {
      m.classList.add('closing');
      clearTimeout(app.modalHideT);
      app.modalHideT = setTimeout(function () { m.classList.add('hidden'); m.classList.toggle('closing', false); }, 220);
    }
    if (cb) cb();
  }

  function confirmDialog(title, text, okLabel, onOk) {
    var body = h('div');
    body.appendChild(h('p', {}, text));
    var row = h('div', { class: 'btn-row' });
    row.appendChild(h('button', { class: 'ghost', onclick: closeModal }, 'Cancel'));
    row.appendChild(h('button', { class: 'primary', onclick: function () { closeModal(); onOk(); } }, okLabel));
    body.appendChild(row);
    openModal(title, body);
  }

  function showPromo(seat, cb) { showPromoColor(seatColor(seat), cb); }
  function showPromoColor(color, cb) {
    var box = $('#promoChoices');
    box.innerHTML = '';
    ['q', 'r', 'b', 'n'].forEach(function (t) {
      var b = h('button', { 'aria-label': { q: 'Queen', r: 'Rook', b: 'Bishop', n: 'Knight' }[t] });
      b.style.backgroundImage = 'url("' + Pieces.url(t, color, S.pieceStyle) + '")';
      b.addEventListener('click', function () { $('#promo').classList.add('hidden'); cb(t); });
      box.appendChild(b);
    });
    $('#promo').classList.remove('hidden');
  }

  function showPass(seat, who, subText, after) {
    app.passOpen = true;
    app.passAfter = after || null;
    $('#passName').textContent = who || seatName(seat);
    var d = $('#passDot');
    d.style.background = seatColor(seat); d.style.color = seatColor(seat);
    var seatLabel = MODES[app.setup.mode].seats[seat];
    var sub = (seatName(seat) === seatLabel ? '' : seatLabel) + (app.setup.mode === 'teams' ? ' · Team ' + (seat % 2 ? 'Moon' : 'Sun') : '');
    if (app.clocks) sub += (sub ? ' · ' : '') + fmtClock(app.clocks[seat]) + ' left';
    sub = sub.replace(/^ · /, '');
    if (subText) sub = subText + (app.clocks ? ' · ' + fmtClock(app.clocks[seat]) + ' left' : '');
    $('#passSub').textContent = sub;
    $('#pass').classList.toggle('opaque', !!app.setup.fog);
    $('#pass').classList.remove('hidden');
    Sound.play('turn');
  }
  function hidePass() {
    app.passOpen = false;
    app.passAfter = null;
    $('#pass').classList.add('hidden');
    app.lastTick = performance.now();
  }

  function toast(text, ms) {
    var t = $('#toast');
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(app.toastTimer);
    app.toastTimer = setTimeout(function () { t.classList.remove('show'); }, ms || 1200);
  }

  /* ---------------- confetti ---------------- */
  function confetti() {
    if (!S.animations) return;
    var c = $('#confetti'), ctx = c.getContext('2d');
    var W = c.width = innerWidth * devicePixelRatio, H = c.height = innerHeight * devicePixelRatio;
    var cols = ['#f6d98f', '#d9a94e', '#b5812f', '#fff3d6', '#8f5f24'];
    var parts = [];
    for (var i = 0; i < 160; i++) {
      parts.push({ x: W / 2 + (Math.random() - .5) * W * .3, y: H * .35, vx: (Math.random() - .5) * 18 * devicePixelRatio,
        vy: (-Math.random() * 16 - 6) * devicePixelRatio, s: (4 + Math.random() * 6) * devicePixelRatio, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: cols[i % cols.length] });
    }
    var t0 = performance.now();
    (function frame(t) {
      var el = t - t0;
      ctx.clearRect(0, 0, W, H);
      parts.forEach(function (p) {
        p.vy += .45 * devicePixelRatio; p.vx *= .99; p.x += p.vx; p.y += p.vy; p.r += p.vr;
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.r);
        ctx.globalAlpha = Math.max(0, 1 - el / 2800);
        ctx.fillStyle = p.c; ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore();
      });
      if (el < 2800) requestAnimationFrame(frame); else ctx.clearRect(0, 0, W, H);
    })(t0);
  }

  /* ================================================================== */
  /*  Persistence & export                                               */
  /* ================================================================== */
  function persist() {
    if (!app.game) return;
    Store.saveGame({
      setup: app.setup, game: app.game.serialize(), clocks: app.clocks,
      whispers: app.whispers, coachLeft: app.coachLeft,
      ply: app.game.plyCount(), finished: gameOver(), ts: Date.now()
    });
  }

  function resume() {
    var saved = Store.loadGame();
    if (!saved) return;
    try {
      newGame(Store.sanitizeSetup(saved.setup), saved.game, Store.sanitizeClocks(saved.clocks, saved.setup), {
        whispers: Store.sanitizeWhispers(saved.whispers),
        coachLeft: Array.isArray(saved.coachLeft) ? saved.coachLeft.map(function (n) { return Math.max(0, Math.min(3, parseInt(n, 10) || 0)); }) : null
      });
    }
    catch (e) { console.error(e); Store.clearGame(); toast('Saved game could not be restored', 1600); refreshHome(); }
  }

  function gameText() {
    var g = app.game;
    if (!isFour()) {
      var t = timeSpec(app.setup);
      var d = new Date();
      return g.pgn({
        Event: 'Aurum Chess (local)', Site: 'This device',
        Date: d.getFullYear() + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + ('0' + d.getDate()).slice(-2),
        White: isTeamMode() ? roster(0).join(' / ') : seatName(0), Black: isTeamMode() ? roster(1).join(' / ') : seatName(1),
        TimeControl: t ? (t.min * 60) + '+' + t.inc : '-'
      });
    }
    var lines = ['Aurum Chess — ' + modeOf().title, 'Players: ' + [0, 1, 2, 3].map(function (s) { return modeOf().seats[s] + ' ' + seatName(s); }).join(', ')];
    var r = gameResult();
    if (r) lines.push('Result: ' + resultText(r) + ' (' + r.reason + ')');
    if (app.setup.mode === 'ffa') lines.push('Points: ' + [0, 1, 2, 3].map(function (s) { return seatName(s) + ' ' + g.state.score[s]; }).join(', '));
    lines.push('');
    var round = 0, prev = 99, line = '';
    g.history.forEach(function (rec) {
      if (rec.seat <= prev) { if (line) lines.push(line); round++; line = round + '.'; }
      line += ' ' + rec.san;
      prev = rec.seat;
    });
    if (line) lines.push(line);
    return lines.join('\n');
  }

  function download(name, text, type) {
    var blob = new Blob([text], { type: type || 'text/plain' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  function exportGame() {
    var text = gameText();
    var body = h('div');
    body.appendChild(h('p', { class: 'muted' }, isFour() ? 'Move record of this game.' : 'PGN — opens in any chess program.'));
    var ta = h('textarea', { class: 'code', readonly: 'readonly' });
    ta.value = text;
    body.appendChild(ta);
    var row = h('div', { class: 'btn-row' });
    row.appendChild(h('button', { class: 'ghost', onclick: function () {
      ta.select();
      (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { toast('Copied', 900); }, function () { document.execCommand('copy'); toast('Copied', 900); });
    } }, 'Copy'));
    row.appendChild(h('button', { class: 'primary', onclick: function () {
      download('aurum-' + app.setup.mode + '-' + Date.now() + (isFour() ? '.txt' : '.pgn'), text);
    } }, 'Download'));
    body.appendChild(row);
    openModal('Export game', body);
  }

  /* ================================================================== */
  /*  Settings / players / history / rules modals                        */
  /* ================================================================== */
  function toggleField(label, sub, key, after) {
    var f = h('div', { class: 'field' });
    f.appendChild(h('div', { class: 'lbl' }, '<span>' + label + '</span>' + (sub ? '<small>' + sub + '</small>' : '')));
    var sw = h('label', { class: 'switch' });
    var inp = h('input', { type: 'checkbox' });
    inp.checked = !!S[key];
    inp.addEventListener('change', function () { S[key] = inp.checked; saveSettings(); if (after) after(); });
    sw.appendChild(inp); sw.appendChild(h('span'));
    f.appendChild(sw);
    return f;
  }

  function refreshGameView() {
    if (app.screen === 'game' && app.game) {
      if (S.autoRotate) setupBoard(desiredRotation(false)); else setupBoard(app.board.r);
      renderAll();
    }
  }

  function openSettings() {
    var body = h('div');
    body.appendChild(h('h4', {}, 'Board'));
    var grid = h('div', { class: 'theme-grid' });
    BOARD_THEMES.forEach(function (t) {
      var b = h('button', { class: 'theme-opt' + (S.boardTheme === t[0] ? ' active' : '') });
      var mini = h('div', { class: 'mini' });
      mini.style.background = 'repeating-conic-gradient(var(--sq-dark) 0 25%, var(--sq-light) 0 50%) 0 0 / 28px 28px';
      mini.style.boxShadow = '0 0 0 3px var(--frame)';
      b.appendChild(mini);
      b.appendChild(document.createTextNode(t[1]));
      mini.style.cssText += ';' + themeVars(t[0]);
      b.addEventListener('click', function () {
        S.boardTheme = t[0]; saveSettings();
        $$('.theme-opt', grid).forEach(function (x) { x.classList.remove('active'); });
        b.classList.add('active');
      });
      grid.appendChild(b);
    });
    body.appendChild(grid);

    body.appendChild(h('h4', {}, 'Pieces'));
    var ps = h('div', { class: 'chips' });
    [['gilded', 'Gilded'], ['flat', 'Flat classic']].forEach(function (o) {
      var c = h('button', { class: 'chip' + (S.pieceStyle === o[0] ? ' active' : '') }, o[1]);
      c.addEventListener('click', function () {
        S.pieceStyle = o[0]; saveSettings();
        $$('.chip', ps).forEach(function (x) { x.classList.remove('active'); }); c.classList.add('active');
        renderColorRows(); refreshGameView();
      });
      ps.appendChild(c);
    });
    body.appendChild(ps);
    var colorsBox = h('div');
    body.appendChild(colorsBox);
    function renderColorRows() {
      colorsBox.innerHTML = '';
      [['classic', 'Default colours · Classic', ['White', 'Black']], ['four', 'Default colours · Four players', ['Red', 'Blue', 'Yellow', 'Green']]].forEach(function (grp) {
        colorsBox.appendChild(h('p', { class: 'muted', style: 'margin:12px 0 6px;font-size:13px' }, grp[1]));
        var row = h('div', { class: 'color-row' });
        S.seatColors[grp[0]].forEach(function (c, i) {
          var sw = h('label', { class: 'swatch', title: grp[2][i] });
          var img = h('img', { alt: '', src: Pieces.url('q', c, S.pieceStyle) });
          var inp = h('input', { type: 'color', value: c });
          inp.addEventListener('input', function () { S.seatColors[grp[0]][i] = inp.value; img.src = Pieces.url('q', inp.value, S.pieceStyle); });
          inp.addEventListener('change', function () { saveSettings(); });
          sw.appendChild(inp); sw.appendChild(img);
          row.appendChild(sw);
        });
        colorsBox.appendChild(row);
      });
      var reset = h('button', { class: 'chip', style: 'margin-top:10px' }, 'Reset colours');
      reset.addEventListener('click', function () { S.seatColors = JSON.parse(JSON.stringify(Store.DEFAULTS.seatColors)); saveSettings(); renderColorRows(); });
      colorsBox.appendChild(reset);
      colorsBox.appendChild(h('p', { class: 'muted', style: 'font-size:12px' }, 'Players can also pick their own colour on the setup screen before each game.'));
    }
    renderColorRows();

    body.appendChild(h('h4', {}, 'Pass-and-play'));
    body.appendChild(toggleField('Rotate board to the player to move', 'Each player sees their own side at the bottom', 'autoRotate', refreshGameView));
    body.appendChild(toggleField('Table mode', 'Pieces face their owners — for a tablet lying flat between players (turn rotation off)', 'tableMode', refreshGameView));
    body.appendChild(toggleField('Hand-off screen', 'Hide the board between turns until the next player is ready', 'passScreen'));

    body.appendChild(h('h4', {}, 'Help & visuals'));
    body.appendChild(toggleField('Show legal moves', '', 'showLegal', refreshGameView));
    body.appendChild(toggleField('Highlight last move', '', 'showLastMove', refreshGameView));
    body.appendChild(toggleField('Coordinates', '', 'showCoords'));
    body.appendChild(toggleField('Animations', '', 'animations'));
    body.appendChild(toggleField('Ambient glow', '', 'ambientGlow'));

    body.appendChild(h('h4', {}, 'Sound'));
    body.appendChild(toggleField('Sound effects', '', 'sound'));
    var vf = h('div', { class: 'field' });
    vf.appendChild(h('div', { class: 'lbl' }, '<span>Volume</span>'));
    var vol = h('input', { type: 'range', min: 0, max: 1, step: 0.05, value: S.volume });
    vol.addEventListener('change', function () { S.volume = +vol.value; saveSettings(); Sound.play('move'); });
    vf.appendChild(vol);
    body.appendChild(vf);

    body.appendChild(h('h4', {}, 'Your data'));
    body.appendChild(h('p', { class: 'muted', style: 'font-size:13px;margin:0 0 8px' }, 'Stored only in this browser. Back it up to move it to another device.'));
    var dr = h('div', { class: 'chips' });
    dr.appendChild(h('button', { class: 'chip', onclick: function () { download('aurum-chess-backup.json', Store.exportAll(), 'application/json'); } }, 'Export backup'));
    var file = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
    file.addEventListener('change', function () {
      var f = file.files[0]; if (!f) return;
      if (f.size > 5 * 1024 * 1024) { toast('Backup file is too large', 1500); return; }
      f.text().then(function (txt) {
        try { Store.importAll(txt); S = Store.settings(); applySettings(); closeModal(); toast('Backup restored', 1200); }
        catch (e) { toast('Not a valid backup', 1400); }
      });
    });
    dr.appendChild(file);
    dr.appendChild(h('button', { class: 'chip', onclick: function () { file.click(); } }, 'Import backup'));
    dr.appendChild(h('button', { class: 'chip danger', onclick: function () {
      confirmDialog('Erase all data', 'Delete every setting, player, rivalry, saved game and history entry from this device? This cannot be undone.', 'Erase everything', function () {
        cancelBot(); Store.eraseAll(); S = Store.settings(); applySettings(); app.game = null; show('home'); toast('All local data erased', 1500);
      });
    } }, 'Erase all data'));
    dr.appendChild(h('button', { class: 'chip danger', onclick: function () {
      confirmDialog('Reset settings', 'Restore all settings to their defaults?', 'Reset', function () { Store.resetSettings(); S = Store.settings(); applySettings(); refreshGameView(); });
    } }, 'Reset settings'));
    body.appendChild(dr);
    openModal('Settings', body, function () { refreshGameView(); });
  }

  // Inline CSS variables of a theme (for previews).
  var THEME_CACHE = {};
  function themeVars(name) {
    if (THEME_CACHE[name]) return THEME_CACHE[name];
    var probe = h('div', { class: '' });
    document.body.appendChild(probe);
    var saved = document.body.className;
    document.body.className = saved.replace(/\btheme-\S+/g, '') + ' theme-' + name;
    var cs = getComputedStyle(document.body);
    var v = '--sq-light:' + cs.getPropertyValue('--sq-light') + ';--sq-dark:' + cs.getPropertyValue('--sq-dark') + ';--frame:' + cs.getPropertyValue('--frame');
    document.body.className = saved;
    probe.remove();
    THEME_CACHE[name] = v;
    return v;
  }

  function openPlayers() {
    var body = h('div');
    var stats = Store.stats();
    var keys = Object.keys(stats).sort(function (a, b) { return (stats[b].last || 0) - (stats[a].last || 0); });
    var add = h('div', { class: 'field' });
    var inp = h('input', { type: 'text', placeholder: 'New player name', maxlength: 24, style: 'flex:1;background:rgba(0,0,0,.25);border:1px solid var(--line);border-radius:10px;padding:10px 12px' });
    add.appendChild(inp);
    add.appendChild(h('button', { class: 'primary', onclick: function () { if (inp.value.trim()) { Store.addProfile(inp.value); openPlayers(); } } }, 'Add'));
    body.appendChild(add);
    if (!keys.length) {
      body.appendChild(h('p', { class: 'muted' }, 'No players yet. Names you type on the setup screen are remembered here with their results.'));
    } else {
      var t = '<table class="table"><tr><th>Player</th><th class="num">Played</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">Win %</th><th class="num">Best streak</th><th></th></tr>';
      keys.forEach(function (k) {
        var p = stats[k], tot = { played: 0, won: 0, lost: 0, drawn: 0, best: 0 };
        Object.keys(p.modes).forEach(function (m) {
          var x = p.modes[m];
          tot.played += x.played; tot.won += x.won; tot.lost += x.lost; tot.drawn += x.drawn; tot.best = Math.max(tot.best, x.best || 0);
        });
        var pct = tot.played ? Math.round(100 * tot.won / tot.played) + '%' : '—';
        var per = Object.keys(p.modes).map(function (m) { var x = p.modes[m]; return (MODES[m] ? MODES[m].title : m === 'bughouse' ? 'Bughouse' : m) + ' ' + x.won + '/' + x.played + (m === 'ffa' && x.points ? ' · ' + x.points + ' pts' : ''); }).join(' · ');
        t += '<tr><td><b>' + esc(p.name) + '</b><br><small class="muted">' + esc(per || 'no games yet') + '</small></td><td class="num">' + tot.played + '</td><td class="num">' + tot.won + '</td><td class="num">' + tot.drawn + '</td><td class="num">' + tot.lost + '</td><td class="num">' + pct + '</td><td class="num">' + tot.best + '</td>' +
          '<td><button class="icon-btn sm" data-del="' + esc(k) + '" aria-label="Delete">×</button></td></tr>';
      });
      body.appendChild(h('div', { style: 'overflow-x:auto' }, t + '</table>'));
      $$('[data-del]', body).forEach(function (b) {
        b.addEventListener('click', function () {
          var name = stats[b.dataset.del].name;
          confirmDialog('Delete player', 'Remove ' + esc(name) + ' and their stats?', 'Delete', function () { Store.deleteProfile(name); openPlayers(); });
        });
      });
    }
    var rivals = Store.rivalries();
    if (rivals.length) {
      body.appendChild(h('h4', {}, 'Rivalries'));
      rivals.forEach(function (r) { body.appendChild(h('div', { class: 'rivalry' }, '⚔ <span>' + esc(Store.rivalryText(r)) + '</span>')); });
    }
    openModal('Players', body);
  }

  function openArchive() {
    var body = h('div');
    var list = Store.archive();
    var imp = h('div', { class: 'chips', style: 'margin-bottom:12px' });
    imp.appendChild(h('button', { class: 'chip', onclick: importPgnDialog }, 'Import PGN'));
    if (list.length) imp.appendChild(h('button', { class: 'chip danger', onclick: function () { confirmDialog('Clear history', 'Delete all finished games?', 'Clear', function () { Store.clearArchive(); }); } }, 'Clear history'));
    body.appendChild(imp);
    if (!list.length) body.appendChild(h('p', { class: 'muted' }, 'Finished games appear here. Up to 30 are kept on this device.'));
    list.forEach(function (e) {
      var it = h('div', { class: 'archive-item' });
      var names = e.players.map(function (p) { return '<span data-fg="' + safeColor(p.color) + '">●</span> ' + esc(p.name); }).join(' &nbsp;');
      it.innerHTML = '<div class="t"><b>' + esc((MODES[e.mode] || MODES.classic).title) + '</b><small>' + esc(new Date(+e.date || 0).toLocaleString()) + '</small></div>' +
        '<div class="mt4">' + names + '</div><small>' + esc(e.result) + ' · ' + (parseInt(e.plies, 10) || 0) + ' moves</small>';
      paint(it);
      var acts = h('div', { class: 'acts' });
      acts.appendChild(h('button', { class: 'chip', onclick: function () {
        closeModal();
        try {
          newGame(Store.sanitizeSetup(e.setup), e.save, null);
          app.finished = true;
          enterReview(0);
        } catch (err) { toast('Could not open game', 1400); }
      } }, 'Replay'));
      if (e.story && e.story.length) acts.appendChild(h('button', { class: 'chip', onclick: function () {
        var b = h('div'); b.appendChild(storyEl(e.story));
        var txt = e.story.join(' ');
        var row = h('div', { class: 'btn-row' });
        row.appendChild(h('button', { class: 'ghost', onclick: function () { if (navigator.clipboard) navigator.clipboard.writeText(txt); toast('Copied', 900); } }, 'Copy story'));
        b.appendChild(row);
        openModal('Story', b);
      } }, 'Story'));
      it.appendChild(acts);
      body.appendChild(it);
    });
    openModal('Game history', body);
  }

  function importPgnDialog() {
    var body = h('div');
    body.appendChild(h('p', { class: 'muted' }, 'Paste a PGN to replay it or continue playing from its last position (pass-and-play).'));
    var ta = h('textarea', { class: 'code', placeholder: '1. e4 e5 2. Nf3 Nc6 …' });
    body.appendChild(ta);
    var row = h('div', { class: 'btn-row' });
    row.appendChild(h('button', { class: 'primary', onclick: function () {
      try {
        if (ta.value.length > 200000) throw new Error('too large');
        var r = ClassicGame.fromPgn(ta.value);
        var s = defaultSetup('classic');
        if (r.headers.White) s.players[0].name = Store.cleanName(r.headers.White) || 'White';
        if (r.headers.Black) s.players[1].name = Store.cleanName(r.headers.Black) || 'Black';
        closeModal();
        newGame(s, r.game.serialize(), null);
      } catch (e) { toast('Could not read that PGN', 1500); }
    } }, 'Open'));
    body.appendChild(row);
    openModal('Import PGN', body);
  }

  function openRules() {
    openModal('How to play', [
      '<h4>Playing on one device</h4>',
      '<ul><li>Tap a piece, then tap a highlighted square — or drag it.</li>',
      '<li>The board turns so whoever is to move sits at the bottom. Prefer a tablet flat on the table? Turn rotation off and switch on <b>Table mode</b> in Settings.</li>',
      '<li>Turn on the <b>hand-off screen</b> to hide the board between turns and pause the clocks while the device changes hands.</li>',
      '<li>Any seat can be a computer player, so you can fill empty chairs.</li>',
      '<li>Your game saves after every move. Close the app and pick it up later.</li></ul>',
      '<h4>Classic (1 v 1)</h4>',
      '<p>Standard chess: castling, en passant, promotion, checkmate, stalemate, threefold repetition, the 50-move rule and insufficient material. <b>Handicap</b> games remove a white piece so a stronger player can give odds.</p>',
      '<h4>Four Kingdoms (free-for-all)</h4>',
      '<ul><li>Four armies on a cross-shaped 14×14 board. Turn order: Red → Blue → Yellow → Green.</li>',
      '<li>Pawns move away from their own side and promote on the 8th rank (the centre) by default.</li>',
      '<li>Points for captures: pawn 1, knight 3, bishop 5, rook 5, queen 9 (a promoted queen is worth 1). Checkmating a player: +20. A player who is stalemated gets +20 and leaves the game.</li>',
      '<li>A player who is checkmated, stalemated, resigns or runs out of time is out. Their pieces turn grey, stay on the board as obstacles and can be captured for 0 points.</li>',
      '<li>Kings are never captured. When one player is left, the highest score wins (or, under <i>Last king standing</i>, the survivor wins).</li></ul>',
      '<h4>Alliance (2 v 2)</h4>',
      '<ul><li>Partners sit opposite: <b>Red + Yellow</b> vs <b>Blue + Green</b>.</li>',
      '<li>You cannot capture your partner\'s pieces, and their pieces block yours.</li>',
      '<li>Checkmate either opponent to win for your team. Stalemate is a draw.</li></ul>',
      '<h4>Variants (Classic setup)</h4>',
      '<ul><li><b>Chess960</b>: the back rank is shuffled (bishops on opposite colours, king between the rooks). Castle by moving your king onto the rook, or straight to the g- or c-file; king and rook end where they would in normal chess.</li>',
      '<li><b>Three-Check</b>: checkmate wins, and so does giving your third check. Dots on each name count checks.</li>',
      '<li><b>King of the Hill</b>: bring your king safely to d4, e4, d5 or e5 (lit up on the board) to win at once.</li>',
      '<li><b>Dice Chess</b>: at the start of each turn a die picks the piece type you must move (pawn, knight, bishop, rook, queen or king). If none of that type can move it rolls again. Check still has to be answered.</li>',
      '<li><b>Armageddon</b>: White has more time (Black gets about four fifths), but a draw of any kind counts as a win for Black. Needs a clock.</li>',
      '<li><b>Duck Chess</b>: every turn, move a piece and then move the duck to any other empty square. The duck blocks everyone and cannot be captured. There is no check: you may leave your king in danger, and capturing the king wins. A player with no move at all wins.</li></ul>',
      '<h4>Team & party modes</h4>',
      '<ul><li><b>Hand & Brain</b>: two per side. The Brain picks a piece type in secret, the Hand must move one of that type. The device is handed over in between; roles can swap every move.</li>',
      '<li><b>Relay</b>: up to four per side. Teammates take turns move by move, no talking. The hand-off screen names who is next.</li>',
      '<li><b>Tournament Night</b>: 3–8 names. Round robin (everyone plays everyone; win 1, draw ½, Sonneborn-Berger tie-break), knockout (a drawn game goes to an Armageddon decider) or winner-stays-on. Standings are kept on this device.</li>',
      '<li><b>Bughouse</b>: two boards side by side, four players. Team Sun plays White on board A and Black on board B. Pieces you capture go to your partner, who can drop one on an empty square as their move (pawns not on the first or last rank; promoted pieces return as pawns). Mate or a flag on either board ends the match. Bughouse matches are not saved if you leave.</li></ul>',
      '<h4>Special features</h4>',
      '<ul><li><b>Coach</b> (turn on per player in setup): warns right after a move that leaves a piece hanging or allows mate in one, highlights the danger, and offers up to 3 free take-backs per game.</li>',
      '<li><b>Fog of war</b>: you only see your own pieces and the squares they can move to or attack. Everything else is dark, and other players\' moves show as •••. The hand-off screen hides the board while the device changes hands. Normal check rules still apply.</li>',
      '<li><b>Partner whispers</b> (Alliance): tap <i>Whisper</i> on your turn to seal a note for your partner. It opens only on their turn, after the hand-off.</li>',
      '<li><b>Rivalries</b>: head-to-head records between named players, shown at setup and after each game.</li>',
      '<li><b>Story of the game</b>: every finished game gets a short written recap, kept in History.</li></ul>',
      '<h4>Shortcuts</h4>',
      '<p><b>U</b> undo · <b>F</b> rotate board · <b>M</b> sound · <b>←/→</b> step through moves · <b>Esc</b> close</p>',
      '<h4>Credits</h4>',
      '<p class="muted small">Classic rules and drops: <a class="gold-link" href="https://github.com/jhlywa/chess.js" target="_blank" rel="noopener noreferrer">chess.js</a> (BSD-2-Clause). Piece shapes: Colin M.L. Burnett\'s chess set (GPLv2+), recoloured. Four-player, Duck Chess and Bughouse engines, computer players, design and sounds: Aurum Chess. Duck Chess was invented by Tim Paulden.</p>'
    ].join(''));
  }

  /* ================================================================== */
  /*  Tournament Night                                                   */
  /* ================================================================== */
  function recordTourneyResult(r) {
    app.tourneyNote = '';
    var t = Store.loadTourney();
    if (!t || t.id !== app.setup.tourney || !app.setup.tmatch) return;
    var outcome = r.draw ? 'draw' : r.winners[0] === 0 ? 'a' : 'b';
    var m = t.matches.filter(function (x) { return x.id === app.setup.tmatch; })[0];
    if (!m || !Tourney.record(t, m.id, outcome)) return;
    Store.saveTourney(t);
    if (t.done) app.tourneyNote = t.champion + ' is the champion of the night!';
    else if (outcome === 'draw' && t.format === 'knockout') app.tourneyNote = 'Drawn — an Armageddon decider settles it.';
    else { var nx = Tourney.next(t); if (nx) app.tourneyNote = 'Next up: ' + nx.a + ' vs ' + nx.b + '.'; }
  }

  function openTourney() {
    if (!app.tDraft) app.tDraft = { names: ['', '', '', ''], format: 'roundrobin', variant: 'standard', time: '5+0' };
    renderTourney();
    show('tourney');
  }

  function renderTourney() {
    var box = $('#tourneyBody');
    box.innerHTML = '';
    var t = Store.loadTourney();
    if (!t) { renderTourneySetup(box); return; }
    var head = h('section', { class: 'panel t-head' });
    var pr = Tourney.progress(t);
    head.appendChild(h('div', { class: 't-meta' },
      '<span class="badge">' + esc(Tourney.FORMATS[t.format]) + '</span><span class="badge">' + esc(variantLabel(t.variant)) + '</span>' +
      '<span class="badge">' + esc(t.time === 'none' ? 'No clock' : t.time.replace('+', ' + ')) + '</span>' +
      '<span class="muted">' + pr.done + (pr.total ? ' of ' + pr.total : '') + ' games played</span>'));
    var nx = Tourney.next(t);
    if (t.done) {
      head.appendChild(h('div', { class: 't-champion' },
        '<img alt="" src="' + Pieces.url('k', '#d9a94e', S.pieceStyle) + '"><div><small>Champion of the night</small><h3>' + esc(t.champion || '—') + '</h3></div>'));
      if (!app.tCelebrated || app.tCelebrated !== t.id) { app.tCelebrated = t.id; setTimeout(confetti, 300); }
    } else if (nx) {
      var card = h('div', { class: 't-next' });
      card.appendChild(h('div', { class: 't-vs' },
        '<span><img alt="" src="' + Pieces.url('k', S.seatColors.classic[0], S.pieceStyle) + '">' + esc(nx.a) + '</span><em>vs</em>' +
        '<span><img alt="" src="' + Pieces.url('k', S.seatColors.classic[1], S.pieceStyle) + '">' + esc(nx.b) + '</span>'));
      card.appendChild(h('p', { class: 'muted' }, (nx.decider ? '<b>Armageddon decider</b> · ' : '') + 'Round ' + nx.round + ' · ' + esc(nx.a) + ' has White'));
      card.appendChild(h('button', { class: 'primary big', onclick: function () { playTourneyMatch(t, nx); } }, 'Play this game'));
      head.appendChild(card);
    }
    box.appendChild(head);

    var st = Tourney.standings(t);
    var tbl = '<table class="table t-table"><tr><th>#</th><th>Player</th><th class="num">P</th><th class="num">W</th><th class="num">D</th><th class="num">L</th><th class="num">Pts</th></tr>';
    st.forEach(function (r, i) {
      tbl += '<tr class="' + (r.out ? 'out' : '') + (t.done && i === 0 ? ' gold' : '') + '"><td>' + (i + 1) + '</td><td>' + esc(r.name) + '</td><td class="num">' + r.played +
        '</td><td class="num">' + r.won + '</td><td class="num">' + r.drawn + '</td><td class="num">' + r.lost + '</td><td class="num"><b>' + r.points + '</b></td></tr>';
    });
    var sp = h('section', { class: 'panel' });
    sp.appendChild(h('h3', {}, t.format === 'knockout' ? 'Field' : 'Standings'));
    sp.appendChild(h('div', {}, tbl + '</table>'));
    box.appendChild(sp);

    var gp = h('section', { class: 'panel' });
    gp.appendChild(h('h3', {}, 'Games'));
    var ul = h('ol', { class: 't-games' });
    t.matches.forEach(function (m) {
      var res = !m.result ? (m === nx ? 'next' : '') : m.result === 'draw' ? '½ – ½' : m.result === 'a' ? '1 – 0' : '0 – 1';
      ul.appendChild(h('li', { class: m.result ? 'done' : m === nx ? 'now' : '' },
        '<span class="r">R' + m.round + '</span><span class="p' + (m.result === 'a' ? ' win' : '') + '">' + esc(m.a) + '</span><b>' + res + '</b><span class="p' + (m.result === 'b' ? ' win' : '') + '">' + esc(m.b) + '</span>' +
        (m.decider ? '<span class="badge">Armageddon</span>' : '')));
    });
    gp.appendChild(ul);
    box.appendChild(gp);

    var row = h('div', { class: 'btn-row' });
    row.appendChild(h('button', { class: 'ghost', onclick: function () {
      confirmDialog(t.done ? 'New tournament?' : 'End this tournament?', t.done ? 'Standings are cleared. Games stay in History.' : 'The standings so far will be lost. Games already played stay in History.', t.done ? 'Start over' : 'End it', function () {
        Store.clearTourney();
        app.tDraft = { names: t.players.slice(), format: t.format, variant: t.variant, time: t.time };
        renderTourney();
      });
    } }, t.done ? 'New tournament' : 'End tournament'));
    box.appendChild(row);
    paint(box);
    Motion.stagger(box);
  }

  function renderTourneySetup(box) {
    var d = app.tDraft;
    var dl = $('#profileNames');
    dl.innerHTML = Store.profileNames().map(function (n) { return '<option value="' + esc(n) + '">'; }).join('');
    var pp = h('section', { class: 'panel' });
    pp.appendChild(h('h3', {}, 'Players · ' + Tourney.MIN + ' to ' + Tourney.MAX));
    var list = h('div', { class: 't-names' });
    d.names.forEach(function (nm, i) {
      var inp = h('input', { type: 'text', value: nm, maxlength: 24, list: 'profileNames', placeholder: 'Player ' + (i + 1), 'aria-label': 'Player ' + (i + 1), autocomplete: 'off' });
      inp.addEventListener('input', function () { d.names[i] = inp.value; });
      list.appendChild(inp);
    });
    pp.appendChild(list);
    var tools = h('div', { class: 'row-actions' });
    if (d.names.length < Tourney.MAX) tools.appendChild(h('button', { class: 'chip', onclick: function () { d.names.push(''); renderTourney(); } }, '+ Player'));
    if (d.names.length > Tourney.MIN) tools.appendChild(h('button', { class: 'chip', onclick: function () { d.names.pop(); renderTourney(); } }, '− Player'));
    pp.appendChild(tools);
    box.appendChild(pp);

    var fp = h('section', { class: 'panel' });
    fp.appendChild(h('h3', {}, 'Format'));
    var fchips = h('div', { class: 'chips' });
    Object.keys(Tourney.FORMATS).forEach(function (f) {
      fchips.appendChild(h('button', { class: 'chip' + (d.format === f ? ' active' : ''), onclick: function () { d.format = f; Sound.play('click'); renderTourney(); } }, Tourney.FORMATS[f]));
    });
    fp.appendChild(fchips);
    fp.appendChild(h('p', { class: 'muted variant-note' }, {
      roundrobin: 'Everyone plays everyone once. Win 1, draw ½. Ties are split by the Sonneborn-Berger score.',
      knockout: 'Lose and you are out. Odd fields give a bye. A drawn game goes to an Armageddon decider.',
      winnerstays: 'The winner keeps the board, the loser joins the back of the queue. Most points after ' + Math.max(4, 2 * (d.names.length - 1)) + ' games wins.'
    }[d.format]));
    var vsel = h('select', { 'aria-label': 'Variant' });
    VARIANT_LIST.forEach(function (o) { var op = h('option', { value: o[0] }, o[1]); if (o[0] === d.variant) op.selected = true; vsel.appendChild(op); });
    vsel.addEventListener('change', function () { d.variant = vsel.value; });
    var vf = h('div', { class: 'field' });
    vf.appendChild(h('div', { class: 'lbl' }, '<span>Variant</span><small>Every game of the night</small>'));
    vf.appendChild(vsel);
    fp.appendChild(vf);
    fp.appendChild(h('h3', {}, 'Clock'));
    var tchips = h('div', { class: 'chips' });
    TIMES.filter(function (x) { return x.id !== 'custom'; }).forEach(function (x) {
      tchips.appendChild(h('button', { class: 'chip' + (d.time === x.id ? ' active' : ''), onclick: function () { d.time = x.id; Sound.play('click'); renderTourney(); } }, x.label));
    });
    fp.appendChild(tchips);
    box.appendChild(fp);

    box.appendChild(h('button', { class: 'primary big', onclick: function () {
      var names = d.names.map(Store.cleanName).filter(Boolean);
      var t;
      try { t = Tourney.create({ players: names, format: d.format, variant: d.variant, time: d.time }); }
      catch (e) { toast(e.message, 1800); return; }
      names.forEach(function (n) { Store.addProfile(n); });
      Store.saveTourney(t);
      Sound.play('promote');
      renderTourney();
    } }, 'Start the tournament'));
    Motion.stagger(box);
  }

  function playTourneyMatch(t, m) {
    var s = defaultSetup('classic');
    s.players[0].name = m.a; s.players[1].name = m.b;
    s.variant = m.variant || t.variant;
    s.time = t.time;
    if (s.variant === 'armageddon' && s.time === 'none') s.time = '5+0';
    s.tourney = t.id; s.tmatch = m.id;
    app.tourneyNote = '';
    Sound.unlock();
    newGame(s);
  }

  function goHome() {
    cancelBot();
    hidePass();
    persist();
    if (app.setup && app.setup.tourney && gameOver() && Store.loadTourney()) { openTourney(); return; }
    show('home');
  }

  /* ================================================================== */
  /*  Wiring                                                             */
  /* ================================================================== */
  function init() {
    applySettings();
    Motion.init({ colors: S.seatColors });
    app.board = new Board($('#board'), { onPress: onPress, onDrop: onDrop });

    $$('.mode-card').forEach(function (b) {
      b.addEventListener('click', function () { Sound.unlock(); Sound.play('click'); openSetup(b.dataset.mode); });
    });
    $('#resumeBtn').addEventListener('click', function () { Sound.unlock(); resume(); });
    $$('[data-open]').forEach(function (b) {
      b.addEventListener('click', function () {
        ({ settings: openSettings, players: openPlayers, archive: openArchive, rules: openRules })[b.dataset.open]();
      });
    });
    $$('[data-back]').forEach(function (b) { b.addEventListener('click', function () { show('home'); }); });
    $$('button.more-card').forEach(function (b) {
      b.addEventListener('click', function () {
        Sound.unlock(); Sound.play('click');
        if (b.dataset.special === 'tourney') openTourney();
        else if (b.dataset.special === 'bughouse') Bughouse.openSetup();
        else openSetup(b.dataset.mode, b.dataset.variant);
      });
    });
    $('#ctMin').addEventListener('change', function () { app.setupDraft.customMin = +this.value; });
    $('#ctInc').addEventListener('change', function () { app.setupDraft.customInc = +this.value; });
    $('#shuffleSeats').addEventListener('click', function () {
      var p = app.setupDraft.players, cols = p.map(function (x) { return x.color; });
      for (var i = p.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var t = p[i]; p[i] = p[j]; p[j] = t; }
      p.forEach(function (x, i) { x.color = cols[i]; });
      Sound.play('click');
      renderSetup();
    });
    $('#allHumans').addEventListener('click', function () {
      app.setupDraft.players.forEach(function (p, i) {
        p.ctrl = 'human';
        if (/Bot /.test(p.name)) p.name = MODES[app.setupDraft.mode].seats[i];
      });
      renderSetup();
    });
    $('#startBtn').addEventListener('click', function () {
      var s = app.setupDraft;
      s.customMin = +$('#ctMin').value || 10; s.customInc = +$('#ctInc').value || 0;
      s.players.forEach(function (p, i) {
        p.name = Store.cleanName(p.name) || MODES[s.mode].seats[i];
        p.color = safeColor(p.color, (MODES[s.mode].four ? S.seatColors.four : S.seatColors.classic)[i]);
      });
      if (s.mode === 'classic' && s.variant === 'armageddon' && s.time === 'none') { s.time = '5+0'; toast('Armageddon needs a clock: 5 min vs 4 min', 1600); }
      if (s.mode === 'classic' && s.variant === 'duck') s.fog = false;
      if (s.roster) s.roster = s.roster.map(function (r, i) {
        var out = r.map(Store.cleanName).filter(Boolean);
        return out.length ? out : [MODES[s.mode].seats[i] + ' 1'];
      });
      if (s.roster) s.roster.forEach(function (r, i) { if (s.players[i].ctrl === 'human') r.forEach(Store.addProfile); });
      Store.saveSetup(s.mode, s);
      s.players.forEach(function (p) { if (p.ctrl === 'human') Store.addProfile(p.name); });
      Sound.unlock();
      newGame(JSON.parse(JSON.stringify(s)));
    });

    $('#gHome').addEventListener('click', goHome);
    $('#gUndo').addEventListener('click', undo);
    $('#gRotate').addEventListener('click', function () {
      var step = isFour() ? 1 : 2;
      app.manualRot = (app.board.r + step) % 4;
      setupBoard(app.manualRot);
      if (S.autoRotate) toast('Rotation is automatic — it follows the turn', 1300);
      renderAll();
    });
    $('#gSound').addEventListener('click', function () { S.sound = !S.sound; saveSettings(); if (S.sound) Sound.play('click'); });
    $('#gSettings').addEventListener('click', openSettings);
    $('#gHint').addEventListener('click', hint);
    $('#gDraw').addEventListener('click', offerDraw);
    $('#gResign').addEventListener('click', resign);
    $('#gExport').addEventListener('click', exportGame);
    $('#rvFirst').addEventListener('click', function () { enterReview(0); });
    $('#rvPrev').addEventListener('click', function () { stepReview(-1); });
    $('#rvNext').addEventListener('click', function () { stepReview(1); });
    $('#rvLast').addEventListener('click', function () { if (gameOver()) enterReview(app.game.plyCount()); else exitReview(); });
    $('#passGo').addEventListener('click', function () {
      var after = app.passAfter; app.passAfter = null;
      hidePass(); Sound.play('click');
      if (after) after();
      var s = app.deliverAfterPass; app.deliverAfterPass = null;
      if (s !== null && s === app.game.turn()) setTimeout(function () { deliverWhisper(s); }, 200);
    });
    $('#gWhisper').addEventListener('click', openWhisper);

    $$('[data-close]').forEach(function (b) { b.addEventListener('click', closeModal); });
    $('#modal').addEventListener('click', function (e) { if (e.target === this) closeModal(); });
    $('#promo').addEventListener('click', function (e) { if (e.target === this) { this.classList.add('hidden'); renderBoard(); } });

    document.addEventListener('keydown', function (e) {
      if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.key === 'Escape') {
        if (!$('#modal').classList.contains('hidden')) closeModal();
        else if (!$('#promo').classList.contains('hidden')) { $('#promo').classList.add('hidden'); renderBoard(); }
        return;
      }
      if (app.screen !== 'game' || isOverlayOpen()) return;
      var k = e.key.toLowerCase();
      if (k === 'u' || ((e.ctrlKey || e.metaKey) && k === 'z')) { e.preventDefault(); undo(); }
      else if (k === 'f') $('#gRotate').click();
      else if (k === 'm') $('#gSound').click();
      else if (e.key === 'ArrowLeft') stepReview(-1);
      else if (e.key === 'ArrowRight') stepReview(1);
    });
    document.addEventListener('visibilitychange', function () { app.lastTick = performance.now(); if (document.hidden) persist(); });
    window.addEventListener('pagehide', persist);

    refreshHome();

    if ('serviceWorker' in navigator && /^https?:/.test(location.protocol)) {
      navigator.serviceWorker.register('sw.js').catch(function () { /* offline cache optional */ });
    }
  }

  // Small toolkit shared with the Bughouse screen.
  window.AurumUI = {
    h: h, esc: esc, paint: paint, show: show, toast: toast, openModal: openModal, closeModal: closeModal,
    confirmDialog: confirmDialog, confetti: confetti, settings: function () { return S; }, safeColor: safeColor,
    fmtClock: fmtClock, showPromo: function (color, cb) { showPromoColor(color, cb); }, isOverlayOpen: isOverlayOpen,
    TIMES: TIMES, timeSpec: timeSpec, goHome: function () { show('home'); }
  };
  init();
  window.AurumApp = app; // handy for debugging
})();
