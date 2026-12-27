/* Aurum Chess — everything is stored locally in this browser (localStorage). */
(function (root) {
  'use strict';
  var KEY_SETTINGS = 'aurum.settings.v1';
  var KEY_STATS = 'aurum.stats.v1';
  var KEY_SAVE = 'aurum.save.v1';
  var KEY_ARCHIVE = 'aurum.archive.v1';
  var KEY_SETUP = 'aurum.setup.v1';
  var KEY_H2H = 'aurum.rivalries.v1';
  var KEY_TOURNEY = 'aurum.tourney.v1';

  var DEFAULTS = {
    boardTheme: 'walnut',
    pieceStyle: 'gilded',
    sound: true,
    volume: 0.7,
    animations: true,
    animSpeed: 220,
    showCoords: true,
    showLegal: true,
    showLastMove: true,
    autoRotate: true,
    tableMode: false,       // 1v1: rotate the far side's pieces to face them
    passScreen: false,      // privacy hand-off screen between turns
    confirmMoves: false,
    ambientGlow: true,
    seatColors: {
      classic: ['#f3e6c8', '#2a1d14'],
      four: ['#c8463d', '#3d74c8', '#e0b23a', '#3f9a60']
    }
  };

  function read(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v ? JSON.parse(v) : fallback;
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }
  var BAD_KEYS = { __proto__: 1, constructor: 1, prototype: 1 };
  function isObj(v) { return !!v && typeof v === 'object' && !Array.isArray(v); }
  function merge(a, b) {
    var out = JSON.parse(JSON.stringify(a));
    if (!isObj(b)) return out;
    for (var k in b) {
      if (!Object.prototype.hasOwnProperty.call(b, k) || BAD_KEYS.hasOwnProperty(k)) continue;
      if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && out[k] && typeof out[k] === 'object') out[k] = merge(out[k], b[k]);
      else out[k] = b[k];
    }
    return out;
  }

  /* ---------- input hygiene: everything read back from storage or a file is untrusted ---------- */
  var HEX = /^#[0-9a-fA-F]{6}$/;
  var MODES = { classic: 2, ffa: 4, teams: 4, relay: 2, handbrain: 2 };
  var VARIANTS = { standard: 1, chess960: 1, threecheck: 1, koth: 1, dice: 1, armageddon: 1, duck: 1 };
  var CTRLS = { human: 1, bot1: 1, bot2: 1, bot3: 1, bot4: 1, bot5: 1,
    'axrlen-v12': 1, 'axrlen-style': 1, 'sf-1320': 1, 'sf-1600': 1, 'sf-2000': 1, 'sf-2600': 1, 'sf-max': 1 };
  var TIMES = { none: 1, '1+0': 1, '3+2': 1, '5+0': 1, '10+0': 1, '15+10': 1, '30+0': 1, custom: 1 };
  var ODDS = { none: 1, pawn: 1, knight: 1, rook: 1, queen: 1 };
  function has(o, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k); }
  function cleanName(s) {
    return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);
  }
  function clampInt(v, lo, hi, d) { v = parseInt(v, 10); return isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; }
  function sanitizeSetup(s) {
    if (!isObj(s)) return null;
    var mode = has(MODES, s.mode) ? s.mode : 'classic', n = MODES[mode];
    var players = (Array.isArray(s.players) ? s.players : []).slice(0, n).map(function (p) {
      p = isObj(p) ? p : {};
      return { name: cleanName(p.name), ctrl: has(CTRLS, p.ctrl) ? p.ctrl : 'human',
        color: HEX.test(p.color) ? p.color : '#8c8579', coach: p.coach === true };
    });
    while (players.length < n) players.push({ name: '', ctrl: 'human', color: '#8c8579', coach: false });
    return {
      mode: mode, players: players,
      time: has(TIMES, s.time) ? s.time : 'none',
      customMin: clampInt(s.customMin, 1, 180, 10), customInc: clampInt(s.customInc, 0, 60, 5),
      odds: has(ODDS, s.odds) ? s.odds : 'none',
      promoRank: s.promoRank == 11 ? 11 : 8,
      winCondition: s.winCondition === 'survival' ? 'survival' : 'points',
      tourney: typeof s.tourney === 'string' ? s.tourney.replace(/[^a-z0-9]/gi, '').slice(0, 16) || null : null,
      tmatch: typeof s.tmatch === 'string' && /^m\d{1,3}$/.test(s.tmatch) ? s.tmatch : null,
      fog: s.fog === true && !(mode === 'classic' && s.variant === 'duck'), whispers: s.whispers !== false,
      variant: mode === 'classic' && has(VARIANTS, s.variant) ? s.variant : 'standard',
      hbSwap: s.hbSwap !== false,
      roster: mode === 'relay' || mode === 'handbrain' ? [0, 1].map(function (i) {
        var r = Array.isArray(s.roster) && Array.isArray(s.roster[i]) ? s.roster[i] : [];
        r = r.slice(0, mode === 'handbrain' ? 2 : 4).map(cleanName).filter(Boolean);
        while (r.length < (mode === 'handbrain' ? 2 : 1)) r.push((i ? 'Black ' : 'White ') + (r.length + 1));
        return r;
      }) : null
    };
  }
  function sanitizeClocks(c, setup) {
    if (!Array.isArray(c)) return null;
    var n = setup && has(MODES, setup.mode) ? MODES[setup.mode] : c.length;
    if (c.length !== n) return null;
    return c.map(function (v) { v = +v; return isFinite(v) ? Math.max(0, Math.min(v, 6 * 3600000)) : 0; });
  }
  function sanitizeWhispers(w) {
    var out = {};
    if (!isObj(w)) return out;
    for (var k = 0; k < 4; k++) {
      var x = w[k];
      if (isObj(x) && typeof x.text === 'string') out[k] = { from: clampInt(x.from, 0, 3, 0), text: x.text.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 90) };
    }
    return out;
  }
  function onlyObj(v) { return isObj(v) ? JSON.parse(JSON.stringify(v), function (k, val) { return BAD_KEYS.hasOwnProperty(k) ? undefined : val; }) : {}; }
  function sanitizeStats(st) {
    var out = {}; st = onlyObj(st);
    Object.keys(st).slice(0, 500).forEach(function (k) {
      var p = st[k]; if (!isObj(p)) return;
      var name = cleanName(p.name); if (!name) return;
      var modes = {};
      Object.keys(isObj(p.modes) ? p.modes : {}).forEach(function (m) {
        if (!(has(MODES, m) || m === 'bughouse') || !isObj(p.modes[m])) return;
        var x = p.modes[m], y = {};
        ['played', 'won', 'lost', 'drawn', 'points', 'streak', 'best'].forEach(function (f) { y[f] = clampInt(x[f], 0, 1e7, 0); });
        modes[m] = y;
      });
      out[name.toLowerCase()] = { name: name, modes: modes, created: +p.created || Date.now(), last: +p.last || 0 };
    });
    return out;
  }
  function sanitizeRivalries(r) {
    var out = {}; r = onlyObj(r);
    Object.keys(r).slice(0, 1000).forEach(function (k) {
      var x = r[k]; if (!isObj(x)) return;
      var a = cleanName(x.a), b = cleanName(x.b); if (!a || !b) return;
      out[a.toLowerCase() + '|' + b.toLowerCase()] = { a: a, b: b, aw: clampInt(x.aw, 0, 1e7, 0), bw: clampInt(x.bw, 0, 1e7, 0), d: clampInt(x.d, 0, 1e7, 0), last: +x.last || 0 };
    });
    return out;
  }
  function sanitizeArchive(arr) {
    if (!Array.isArray(arr)) return [];
    return arr.slice(0, 30).filter(isObj).map(function (e) {
      var setup = sanitizeSetup(e.setup);
      return {
        mode: setup ? setup.mode : 'classic', date: +e.date || 0,
        players: (Array.isArray(e.players) ? e.players : []).slice(0, 4).map(function (p) { p = isObj(p) ? p : {}; return { name: cleanName(p.name), ctrl: has(CTRLS, p.ctrl) ? p.ctrl : 'human', color: HEX.test(p.color) ? p.color : '#8c8579' }; }),
        score: Array.isArray(e.score) ? e.score.slice(0, 4).map(function (n) { return clampInt(n, -1e6, 1e6, 0); }) : null,
        result: String(e.result || '').slice(0, 120), plies: clampInt(e.plies, 0, 10000, 0),
        setup: setup, save: isObj(e.save) ? onlyObj(e.save) : null,
        story: Array.isArray(e.story) ? e.story.slice(0, 12).map(function (t) { return String(t).slice(0, 300); }) : undefined
      };
    }).filter(function (e) { return e.setup; });
  }
  function sanitizeSettings(s) {
    s = merge(DEFAULTS, onlyObj(s));
    var out = merge(DEFAULTS, {});
    Object.keys(DEFAULTS).forEach(function (k) {
      if (k === 'seatColors') return;
      if (typeof s[k] === typeof DEFAULTS[k]) out[k] = s[k];
    });
    out.volume = Math.max(0, Math.min(1, +out.volume || 0));
    out.animSpeed = clampInt(out.animSpeed, 0, 1000, 220);
    out.boardTheme = String(out.boardTheme).replace(/[^a-z0-9-]/gi, '').slice(0, 24) || 'walnut';
    out.pieceStyle = String(out.pieceStyle).replace(/[^a-z0-9-]/gi, '').slice(0, 24) || 'gilded';
    ['classic', 'four'].forEach(function (g) {
      var src = s.seatColors && Array.isArray(s.seatColors[g]) ? s.seatColors[g] : [];
      out.seatColors[g] = DEFAULTS.seatColors[g].map(function (d, i) { return HEX.test(src[i]) ? src[i] : d; });
    });
    return out;
  }

  var Store = {
    DEFAULTS: DEFAULTS,
    cleanName: cleanName,
    sanitizeSetup: sanitizeSetup,
    sanitizeClocks: sanitizeClocks,
    sanitizeWhispers: sanitizeWhispers,
    eraseAll: function () {
      [KEY_SETTINGS, KEY_STATS, KEY_SAVE, KEY_ARCHIVE, KEY_SETUP, KEY_H2H, KEY_TOURNEY].forEach(function (k) { try { localStorage.removeItem(k); } catch (e) {} });
    },
    settings: function () { return sanitizeSettings(read(KEY_SETTINGS, {})); },
    saveSettings: function (s) { write(KEY_SETTINGS, s); },
    resetSettings: function () { localStorage.removeItem(KEY_SETTINGS); },

    // Remember the last setup per mode so "New game" is one tap.
    lastSetup: function (mode) { return (read(KEY_SETUP, {}))[mode] || null; },
    saveSetup: function (mode, setup) {
      var all = read(KEY_SETUP, {}); all[mode] = setup; write(KEY_SETUP, all);
    },

    // Player profiles & stats, keyed by name (case-insensitive).
    stats: function () { return read(KEY_STATS, {}); },
    profileNames: function () {
      var s = read(KEY_STATS, {});
      return Object.keys(s).map(function (k) { return s[k].name; }).sort();
    },
    recordResult: function (name, mode, outcome, extra) {
      if (!name) return;
      var all = read(KEY_STATS, {});
      var key = name.trim().toLowerCase();
      if (!key) return;
      if (BAD_KEYS.hasOwnProperty(key)) return;
      var p = all[key] || { name: cleanName(name), modes: {}, created: Date.now() };
      var m = p.modes[mode] || { played: 0, won: 0, lost: 0, drawn: 0, points: 0, streak: 0, best: 0 };
      m.played++;
      if (outcome === 'win') { m.won++; m.streak = Math.max(0, m.streak) + 1; m.best = Math.max(m.best, m.streak); }
      else if (outcome === 'loss') { m.lost++; m.streak = 0; }
      else m.drawn++;
      if (extra && extra.points) m.points += extra.points;
      p.modes[mode] = m;
      p.last = Date.now();
      all[key] = p;
      write(KEY_STATS, all);
    },
    addProfile: function (name) {
      name = cleanName(name);
      var key = name.toLowerCase();
      if (!key || BAD_KEYS.hasOwnProperty(key)) return;
      var all = read(KEY_STATS, {});
      if (!all[key]) { all[key] = { name: name.trim(), modes: {}, created: Date.now() }; write(KEY_STATS, all); }
    },
    deleteProfile: function (name) {
      var all = read(KEY_STATS, {});
      delete all[name.trim().toLowerCase()];
      write(KEY_STATS, all);
    },
    clearStats: function () { localStorage.removeItem(KEY_STATS); localStorage.removeItem(KEY_H2H); },

    // Head-to-head rivalries between named human players.
    recordRivalry: function (nameA, nameB, outcome) { // outcome: 'a' | 'b' | 'draw'
      var a = (nameA || '').trim(), b = (nameB || '').trim();
      if (!a || !b || a.toLowerCase() === b.toLowerCase()) return;
      var swap = a.toLowerCase() > b.toLowerCase();
      if (swap) { var t = a; a = b; b = t; outcome = outcome === 'a' ? 'b' : outcome === 'b' ? 'a' : 'draw'; }
      var all = read(KEY_H2H, {});
      var key = a.toLowerCase() + '|' + b.toLowerCase();
      var r = all[key] || { a: a, b: b, aw: 0, bw: 0, d: 0 };
      r.a = a; r.b = b;
      if (outcome === 'a') r.aw++; else if (outcome === 'b') r.bw++; else r.d++;
      r.last = Date.now();
      all[key] = r;
      write(KEY_H2H, all);
    },
    rivalry: function (nameA, nameB) {
      var a = (nameA || '').trim().toLowerCase(), b = (nameB || '').trim().toLowerCase();
      if (!a || !b || a === b) return null;
      var all = read(KEY_H2H, {});
      return all[a < b ? a + '|' + b : b + '|' + a] || null;
    },
    rivalries: function () {
      var all = read(KEY_H2H, {});
      return Object.keys(all).map(function (k) { return all[k]; }).sort(function (x, y) { return (y.last || 0) - (x.last || 0); });
    },
    rivalryText: function (r) {
      if (!r) return '';
      var total = r.aw + r.bw + r.d;
      var draws = r.d ? ' (' + r.d + ' draw' + (r.d > 1 ? 's' : '') + ')' : '';
      if (r.aw === r.bw) return r.a + ' and ' + r.b + ' are level ' + r.aw + '–' + r.bw + draws + ' after ' + total + ' game' + (total > 1 ? 's' : '');
      var lead = r.aw > r.bw;
      return (lead ? r.a : r.b) + ' leads ' + (lead ? r.b : r.a) + ' ' + Math.max(r.aw, r.bw) + '–' + Math.min(r.aw, r.bw) + draws;
    },

    // Tournament Night (one at a time).
    loadTourney: function () { return root.Tourney ? root.Tourney.sanitize(read(KEY_TOURNEY, null)) : null; },
    saveTourney: function (t) { write(KEY_TOURNEY, t); },
    clearTourney: function () { try { localStorage.removeItem(KEY_TOURNEY); } catch (e) {} },

    // Auto-saved game in progress.
    saveGame: function (data) { write(KEY_SAVE, data); },
    loadGame: function () { return read(KEY_SAVE, null); },
    clearGame: function () { localStorage.removeItem(KEY_SAVE); },

    // Finished-game archive (last 30).
    archive: function () { return read(KEY_ARCHIVE, []); },
    addToArchive: function (entry) {
      var a = read(KEY_ARCHIVE, []);
      a.unshift(entry);
      while (a.length > 30) a.pop();
      if (!write(KEY_ARCHIVE, a)) { a.length = Math.min(a.length, 10); write(KEY_ARCHIVE, a); }
    },
    clearArchive: function () { localStorage.removeItem(KEY_ARCHIVE); },

    exportAll: function () {
      return JSON.stringify({
        app: 'aurum-chess', version: 1, exported: new Date().toISOString(),
        settings: read(KEY_SETTINGS, {}), stats: read(KEY_STATS, {}),
        archive: read(KEY_ARCHIVE, []), setup: read(KEY_SETUP, {}), rivalries: read(KEY_H2H, {})
      }, null, 2);
    },
    importAll: function (text) {
      if (typeof text !== 'string' || text.length > 5 * 1024 * 1024) throw new Error('Backup is too large');
      var d = JSON.parse(text);
      if (!isObj(d) || d.app !== 'aurum-chess') throw new Error('Not an Aurum Chess backup');
      // Validate everything before writing anything.
      var out = {};
      if (d.settings) out[KEY_SETTINGS] = sanitizeSettings(d.settings);
      if (d.stats) out[KEY_STATS] = sanitizeStats(d.stats);
      if (d.archive) out[KEY_ARCHIVE] = sanitizeArchive(d.archive);
      if (d.setup) {
        var su = {};
        Object.keys(MODES).forEach(function (m) { if (isObj(d.setup) && d.setup[m]) { var x = sanitizeSetup(d.setup[m]); if (x && x.mode === m) su[m] = x; } });
        out[KEY_SETUP] = su;
      }
      if (d.rivalries) out[KEY_H2H] = sanitizeRivalries(d.rivalries);
      Object.keys(out).forEach(function (k) { write(k, out[k]); });
    }
  };
  root.Store = Store;
})(window);
