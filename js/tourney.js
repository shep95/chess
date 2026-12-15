/*
 * Aurum Chess — Tournament Night: a whole evening of 1 v 1 games on one device.
 * Formats: round robin (everyone plays everyone), knockout (draws are settled
 * by an Armageddon decider) and winner-stays-on (the winner keeps the board).
 * Pure logic, no DOM: the app renders it and Store keeps it.
 */
(function (root) {
  'use strict';

  var FORMATS = { roundrobin: 'Round robin', knockout: 'Knockout', winnerstays: 'Winner stays on' };
  var MIN = 3, MAX = 8;

  function has(o, k) { return typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k); }
  function uid() { return (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).slice(0, 16); }
  function shuffle(a, rand) {
    rand = rand || Math.random;
    a = a.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rand() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a;
  }
  function match(t, a, b, round, extra) {
    var m = { id: 'm' + (t.matches.length + 1), a: a, b: b, round: round, result: null, variant: t.variant };
    if (extra) for (var k in extra) m[k] = extra[k];
    t.matches.push(m);
    return m;
  }

  // Berger tables via the circle method: each pair meets once, colours alternate.
  function roundRobin(t) {
    var ps = t.players.slice();
    if (ps.length % 2) ps.push(null);
    var n = ps.length, bal = {};
    for (var r = 0; r < n - 1; r++) {
      for (var i = 0; i < n / 2; i++) {
        var a = ps[i], b = ps[n - 1 - i];
        if (a === null || b === null) continue;
        // give White to whoever has had it less often so far
        var da = bal[a] || 0, db = bal[b] || 0;
        if (da > db || (da === db && (r + i) % 2)) { var x = a; a = b; b = x; }
        bal[a] = (bal[a] || 0) + 1; bal[b] = (bal[b] || 0) - 1;
        match(t, a, b, r + 1);
      }
      ps.splice(1, 0, ps.pop());
    }
  }

  function knockoutRound(t, entrants, round) {
    var list = entrants.slice();
    if (list.length % 2) {
      // the top seed of an odd field gets a bye
      t.byes = t.byes || [];
      t.byes.push({ name: list[0], round: round });
      t.waiting = [list.shift()];
    } else t.waiting = [];
    for (var i = 0; i < list.length; i += 2) match(t, list[i], list[i + 1], round);
  }

  function create(opts, rand) {
    var names = [], seen = {};
    (opts.players || []).forEach(function (n) {
      n = String(n || '').trim();
      if (n && !seen[n.toLowerCase()]) { seen[n.toLowerCase()] = 1; names.push(n); }
    });
    if (names.length < MIN || names.length > MAX) throw new Error('A tournament needs ' + MIN + '–' + MAX + ' different names');
    var t = {
      id: uid(), created: Date.now(), format: has(FORMATS, opts.format) ? opts.format : 'roundrobin',
      variant: opts.variant || 'standard', time: opts.time || 'none',
      players: opts.shuffle === false ? names : shuffle(names, rand),
      matches: [], done: false, champion: null
    };
    if (t.format === 'roundrobin') roundRobin(t);
    else if (t.format === 'knockout') knockoutRound(t, t.players, 1);
    else {
      t.queue = t.players.slice(2);
      t.limit = Math.max(4, 2 * (t.players.length - 1));
      match(t, t.players[0], t.players[1], 1);
    }
    return t;
  }

  function next(t) {
    if (t.done) return null;
    for (var i = 0; i < t.matches.length; i++) if (!t.matches[i].result) return t.matches[i];
    return null;
  }

  function winnerOf(m) { return m.result === 'a' ? m.a : m.result === 'b' ? m.b : null; }
  function loserOf(m) { return m.result === 'a' ? m.b : m.result === 'b' ? m.a : null; }

  // outcome: 'a' (m.a won), 'b' (m.b won) or 'draw'
  function record(t, id, outcome) {
    var m = t.matches.filter(function (x) { return x.id === id; })[0];
    if (!m || m.result || t.done) return false;
    if (outcome !== 'a' && outcome !== 'b' && outcome !== 'draw') return false;
    m.result = outcome;
    if (t.format === 'roundrobin') {
      if (!next(t)) finish(t);
    } else if (t.format === 'knockout') {
      if (outcome === 'draw') {
        // Armageddon decider, colours swapped: a draw there counts for Black.
        match(t, m.b, m.a, m.round, { decider: true, variant: 'armageddon' });
        return true;
      }
      var open = t.matches.filter(function (x) { return x.round === m.round && !x.result; });
      if (!open.length) {
        var through = (t.waiting || []).slice();
        t.matches.filter(function (x) { return x.round === m.round && winnerOf(x); }).forEach(function (x) {
          // a drawn game's winner comes from its decider, which is also in this round
          if (through.indexOf(winnerOf(x)) < 0) through.push(winnerOf(x));
        });
        // players knocked out in this round cannot come back through a decider
        var out = t.matches.filter(function (x) { return x.round === m.round && loserOf(x); }).map(loserOf);
        through = through.filter(function (p) { return out.indexOf(p) < 0; });
        if (through.length <= 1) { t.champion = through[0] || null; t.done = true; }
        else knockoutRound(t, through, m.round + 1);
      }
    } else {
      var champ = outcome === 'draw' ? m.a : winnerOf(m);
      var other = champ === m.a ? m.b : m.a;
      t.queue.push(other);
      var played = t.matches.filter(function (x) { return x.result; }).length;
      if (played >= t.limit) finish(t);
      else match(t, champ, t.queue.shift(), played + 1);
    }
    return true;
  }

  function finish(t) {
    t.done = true;
    var st = standings(t);
    t.champion = st.length ? st[0].name : null;
  }

  function standings(t) {
    var rows = {};
    t.players.forEach(function (p) { rows[p] = { name: p, played: 0, won: 0, drawn: 0, lost: 0, points: 0, sb: 0, out: false }; });
    t.matches.forEach(function (m) {
      if (!m.result) return;
      var A = rows[m.a], B = rows[m.b];
      if (!A || !B) return;
      A.played++; B.played++;
      if (m.result === 'draw') { A.drawn++; B.drawn++; A.points += 0.5; B.points += 0.5; }
      else if (m.result === 'a') { A.won++; B.lost++; A.points += 1; }
      else { B.won++; A.lost++; B.points += 1; }
    });
    // Sonneborn-Berger tie-break: the points of the players you beat, half of those you drew.
    t.matches.forEach(function (m) {
      if (!m.result) return;
      var A = rows[m.a], B = rows[m.b];
      if (!A || !B) return;
      if (m.result === 'draw') { A.sb += B.points / 2; B.sb += A.points / 2; }
      else if (m.result === 'a') A.sb += B.points;
      else B.sb += A.points;
    });
    if (t.format === 'knockout') {
      t.matches.forEach(function (m) {
        if (m.result && m.result !== 'draw') rows[loserOf(m)].out = true;
      });
    }
    var list = Object.keys(rows).map(function (k) { return rows[k]; });
    list.sort(function (x, y) {
      if (t.format === 'knockout' && t.champion) { if (x.name === t.champion) return -1; if (y.name === t.champion) return 1; }
      return y.points - x.points || y.sb - x.sb || y.won - x.won || x.name.localeCompare(y.name);
    });
    return list;
  }

  function progress(t) {
    var done = t.matches.filter(function (m) { return m.result; }).length;
    var total = t.format === 'roundrobin' ? t.matches.length : t.format === 'winnerstays' ? t.limit : null;
    return { done: done, total: total };
  }

  /* ---------- everything read back from storage is untrusted ---------- */
  function clean(s) { return String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24); }
  var VARIANTS = { standard: 1, chess960: 1, threecheck: 1, koth: 1, dice: 1, armageddon: 1, duck: 1 };
  var TIMES = { none: 1, '1+0': 1, '3+2': 1, '5+0': 1, '10+0': 1, '15+10': 1, '30+0': 1 };
  function sanitize(d) {
    if (!d || typeof d !== 'object' || Array.isArray(d)) return null;
    var players = (Array.isArray(d.players) ? d.players : []).slice(0, MAX).map(clean).filter(Boolean);
    var names = Object.create(null);
    players = players.filter(function (p) { if (names[p]) return false; names[p] = 1; return true; });
    if (players.length < MIN) return null;
    function known(n) { return typeof n === 'string' && names[n] === 1; }
    var t = {
      id: String(d.id || '').replace(/[^a-z0-9]/gi, '').slice(0, 16) || uid(),
      created: +d.created || 0,
      format: has(FORMATS, d.format) ? d.format : 'roundrobin',
      variant: has(VARIANTS, d.variant) ? d.variant : 'standard',
      time: has(TIMES, d.time) ? d.time : 'none',
      players: players, done: d.done === true,
      champion: known(d.champion) ? d.champion : null,
      matches: (Array.isArray(d.matches) ? d.matches : []).slice(0, 200).filter(function (m) {
        return m && known(m.a) && known(m.b) && m.a !== m.b;
      }).map(function (m, i) {
        return {
          id: 'm' + (i + 1), a: m.a, b: m.b, round: Math.max(1, Math.min(99, parseInt(m.round, 10) || 1)),
          result: m.result === 'a' || m.result === 'b' || m.result === 'draw' ? m.result : null,
          variant: has(VARIANTS, m.variant) ? m.variant : 'standard', decider: m.decider === true
        };
      })
    };
    if (t.format === 'knockout') {
      t.waiting = (Array.isArray(d.waiting) ? d.waiting : []).filter(known).slice(0, 1);
      t.byes = (Array.isArray(d.byes) ? d.byes : []).filter(function (b) { return b && known(b.name); }).slice(0, 8)
        .map(function (b) { return { name: b.name, round: Math.max(1, Math.min(99, parseInt(b.round, 10) || 1)) }; });
    }
    if (t.format === 'winnerstays') {
      t.queue = (Array.isArray(d.queue) ? d.queue : []).filter(known).slice(0, MAX);
      t.limit = Math.max(4, Math.min(30, parseInt(d.limit, 10) || 2 * (players.length - 1)));
    }
    return t;
  }

  var Tourney = {
    FORMATS: FORMATS, MIN: MIN, MAX: MAX,
    create: create, next: next, record: record, standings: standings, progress: progress, sanitize: sanitize
  };
  root.Tourney = Tourney;
  if (typeof module !== 'undefined' && module.exports) module.exports = Tourney;
})(typeof window !== 'undefined' ? window : globalThis);
