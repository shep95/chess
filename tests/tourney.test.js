'use strict';
var assert = require('assert');
var T = require('../js/tourney.js');

function seq(seed) { return function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

// Round robin, 5 players: 10 games, everyone plays 4, no repeats
var t = T.create({ players: ['Ann', 'Bo', 'Cy', 'Di', 'Ed'], format: 'roundrobin' }, seq(7));
assert.strictEqual(t.matches.length, 10);
var pairs = {};
t.matches.forEach(function (m) { var k = [m.a, m.b].sort().join(); assert(!pairs[k], 'pair once'); pairs[k] = 1; });
T.standings(t).forEach(function (r) { assert.strictEqual(r.played, 0); });
var i = 0, m;
while ((m = T.next(t))) { assert(T.record(t, m.id, ['a', 'b', 'draw'][i++ % 3])); }
assert(t.done && t.champion);
var st = T.standings(t);
assert.strictEqual(st[0].name, t.champion);
assert.strictEqual(st.reduce(function (s, r) { return s + r.points; }, 0), 10);
st.forEach(function (r) { assert.strictEqual(r.played, 4); });
assert(!T.record(t, 'm1', 'a'), 'cannot record twice');
// colours roughly balanced
var whites = {}; t.matches.forEach(function (m) { whites[m.a] = (whites[m.a] || 0) + 1; });
Object.keys(whites).forEach(function (k) { assert(whites[k] >= 1 && whites[k] <= 3); });

// Knockout with 5: byes, Armageddon deciders on draws, a single champion
t = T.create({ players: ['A', 'B', 'C', 'D', 'E'], format: 'knockout', shuffle: false });
assert.strictEqual(t.matches.length, 2);
assert.deepStrictEqual(t.waiting, ['A']);
m = T.next(t); T.record(t, m.id, 'draw');
var dec = t.matches[t.matches.length - 1];
assert(dec.decider && dec.variant === 'armageddon' && dec.a === m.b && dec.b === m.a);
var guard = 0;
while ((m = T.next(t)) && guard++ < 20) T.record(t, m.id, m.decider ? 'b' : 'a');
assert(t.done, 'knockout finishes');
assert(['A', 'B', 'C', 'D', 'E'].indexOf(t.champion) >= 0);
var losers = t.matches.filter(function (m) { return m.result && m.result !== 'draw'; }).map(function (m) { return m.result === 'a' ? m.b : m.a; });
assert.strictEqual(losers.length, 4, 'four players knocked out');
assert(losers.indexOf(t.champion) < 0);
assert.strictEqual(T.standings(t)[0].name, t.champion);

// Winner stays on
t = T.create({ players: ['P', 'Q', 'R'], format: 'winnerstays', shuffle: false });
assert.strictEqual(t.limit, 4);
m = T.next(t); assert.deepStrictEqual([m.a, m.b], ['P', 'Q']);
T.record(t, m.id, 'b'); // Q wins, stays
m = T.next(t); assert.deepStrictEqual([m.a, m.b], ['Q', 'R']);
T.record(t, m.id, 'draw'); // champion stays on a draw
m = T.next(t); assert.strictEqual(m.a, 'Q');
T.record(t, m.id, 'a');
m = T.next(t); T.record(t, m.id, 'a');
assert(t.done); assert.strictEqual(t.champion, 'Q');
assert.deepStrictEqual(T.progress(t), { done: 4, total: 4 });

// Validation
assert.throws(function () { T.create({ players: ['a', 'A', 'b'] }); }, /3–8/);
assert.throws(function () { T.create({ players: '123456789'.split('') }); });

// Sanitize: hostile input
var bad = JSON.parse(JSON.stringify(T.create({ players: ['X', 'Y', 'Z'], format: 'knockout' })));
bad.players.push('<img src=x onerror=alert(1)>');
bad.matches.push({ a: 'X', b: 'Nobody', result: 'a' });
bad.matches.push({ a: 'X', b: 'X' });
bad.format = 'evil'; bad.variant = '__proto__'; bad.champion = 'Mallory'; bad.__proto__ = { polluted: true };
var s = T.sanitize(bad);
assert.strictEqual(s.format, 'roundrobin');
assert.strictEqual(s.variant, 'standard');
assert.strictEqual(s.champion, null);
assert(s.players.every(function (p) { return !/[<>]/.test(p); }));
assert(s.matches.every(function (m) { return s.players.indexOf(m.a) >= 0 && s.players.indexOf(m.b) >= 0 && m.a !== m.b; }));
assert.strictEqual({}.polluted, undefined);
assert.strictEqual(T.sanitize({ players: ['a', 'b'] }), null);
assert.strictEqual(T.sanitize('x'), null);
// a sanitized live tournament keeps working
var live = T.create({ players: ['A', 'B', 'C', 'D'], format: 'knockout', shuffle: false });
live = T.sanitize(JSON.parse(JSON.stringify(live)));
guard = 0;
while ((m = T.next(live)) && guard++ < 20) T.record(live, m.id, 'a');
assert(live.done && live.champion === 'A');
console.log('tourney.test.js OK');
