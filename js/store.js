/* Aurum Chess — everything is stored locally in this browser (localStorage). */
(function (root) {
  'use strict';
  var KEY_SETTINGS = 'aurum.settings.v1';
  var KEY_STATS = 'aurum.stats.v1';
  var KEY_SAVE = 'aurum.save.v1';
  var KEY_ARCHIVE = 'aurum.archive.v1';
  var KEY_SETUP = 'aurum.setup.v1';
  var KEY_H2H = 'aurum.rivalries.v1';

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
  function merge(a, b) {
    var out = JSON.parse(JSON.stringify(a));
    for (var k in b) {
      if (b[k] && typeof b[k] === 'object' && !Array.isArray(b[k]) && out[k] && typeof out[k] === 'object') out[k] = merge(out[k], b[k]);
      else out[k] = b[k];
    }
    return out;
  }

  var Store = {
    DEFAULTS: DEFAULTS,
    settings: function () { return merge(DEFAULTS, read(KEY_SETTINGS, {})); },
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
      var p = all[key] || { name: name.trim(), modes: {}, created: Date.now() };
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
      var key = (name || '').trim().toLowerCase();
      if (!key) return;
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
      var d = JSON.parse(text);
      if (d.app !== 'aurum-chess') throw new Error('Not an Aurum Chess backup');
      if (d.settings) write(KEY_SETTINGS, d.settings);
      if (d.stats) write(KEY_STATS, d.stats);
      if (d.archive) write(KEY_ARCHIVE, d.archive);
      if (d.setup) write(KEY_SETUP, d.setup);
      if (d.rivalries) write(KEY_H2H, d.rivalries);
    }
  };
  root.Store = Store;
})(window);
