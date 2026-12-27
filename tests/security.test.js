/* Security regression tests: vendor integrity, storage hygiene, CSP-safe markup. */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');
const assert = require('assert');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

// 1. Vendored chess.js must match the audited upstream build.
const VENDOR_SHA256 = 'ddd1a57d1a578448c4c28dccaa5912df5eece2774be2be48a0d070d61b751893';
assert.strictEqual(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, 'js/vendor/chess.js'))).digest('hex'), VENDOR_SHA256,
  'js/vendor/chess.js changed: re-audit it and update VENDOR_SHA256');

// 2. Store with an in-memory localStorage.
const mem = {};
const localStorage = {
  getItem: (k) => (k in mem ? mem[k] : null),
  setItem: (k, v) => { mem[k] = String(v); },
  removeItem: (k) => { delete mem[k]; }
};
const sandbox = { localStorage, JSON, Date, Math, Object, Array, String, parseInt, isFinite, Error };
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(read('js/store.js'), sandbox);
const Store = sandbox.Store;

// prototype pollution through settings / import
mem['aurum.settings.v1'] = '{"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},"volume":5,"boardTheme":"<img src=x onerror=alert(1)>"}';
const s = Store.settings();
assert.strictEqual(({}).polluted, undefined);
assert.strictEqual(vm.runInContext('({}).polluted', sandbox), undefined);
assert.strictEqual(s.volume, 1, 'volume clamped');
assert.ok(/^[a-z0-9-]+$/i.test(s.boardTheme), 'theme id stripped to safe characters');

// hostile backup is validated before anything is written
const evil = JSON.stringify({
  app: 'aurum-chess',
  settings: { seatColors: { classic: ['red;background:url(//evil)', '#000000'] } },
  stats: { x: { name: '<script>alert(1)</script>Bobby Tables the very long name', modes: { classic: { played: '9e99', won: -4 }, evil: {} } } },
  setup: { classic: { mode: 'classic', players: [{ name: 'A', ctrl: 'rm -rf', color: 'javascript:alert(1)' }], time: '<b>', odds: 'x' } },
  rivalries: { 'a|b': { a: 'Ann', b: 'Ben', aw: 'NaN', bw: 2, d: 0 } },
  archive: [{ mode: 'classic', date: 'x', players: [{ name: '<i>x</i>', color: 'url(x)' }], result: 'r', plies: '99999', setup: { mode: 'nope' } }]
});
Store.importAll(evil);
const st = Store.settings();
assert.strictEqual(st.seatColors.classic[0], Store.DEFAULTS.seatColors.classic[0], 'bad colour replaced by default');
const stats = Store.stats();
const p = stats[Object.keys(stats)[0]];
assert.ok(!/[<>]/.test(p.name) && p.name.length <= 24, 'profile name cleaned');
assert.strictEqual(p.modes.evil, undefined);
assert.strictEqual(p.modes.classic.won, 0);
const su = Store.lastSetup('classic');
assert.strictEqual(su.players.length, 2);
assert.strictEqual(su.players[0].ctrl, 'human');
assert.strictEqual(su.players[0].color, '#8c8579');
assert.strictEqual(su.time, 'none');
assert.strictEqual(su.odds, 'none');
assert.strictEqual(Store.rivalries()[0].aw, 0);
assert.strictEqual(Store.archive()[0].plies, 10000);
assert.ok(!/[<>]/.test(Store.archive()[0].players[0].name));
assert.throws(() => Store.importAll('{"app":"other"}'));
assert.throws(() => Store.importAll('x'.repeat(5 * 1024 * 1024 + 1)));

// sanitizers used on resume
assert.strictEqual(Store.sanitizeClocks([1, 2, 3], { mode: 'classic' }), null);
assert.deepStrictEqual(Array.from(Store.sanitizeClocks([-5, 'x'], { mode: 'classic' })), [0, 0]);
const w = Store.sanitizeWhispers({ 1: { from: 9, text: 'hi\u0000there'.padEnd(200, '!') }, 7: { from: 0, text: 'x' } });
assert.strictEqual(w[1].from, 3);
assert.ok(w[1].text.length <= 90 && !/\u0000/.test(w[1].text));
assert.strictEqual(w[7], undefined);
assert.strictEqual(Store.cleanName('  a\n<b>  c  '), 'ab c');
Store.addProfile('__proto__');
assert.strictEqual(Object.keys(Store.stats()).indexOf('__proto__'), -1);
Store.eraseAll();
assert.strictEqual(Object.keys(mem).length, 0, 'eraseAll removes every key');

// 3. CSP: no inline scripts, handlers or style attributes in shipped markup.
const html = read('index.html');
assert.ok(!/<script(?![^>]*\bsrc=)[^>]*>/i.test(html), 'no inline <script>');
assert.ok(!/\son[a-z]+\s*=/i.test(html), 'no inline event handlers');
assert.ok(!/\sstyle\s*=/i.test(html), 'no style attributes in index.html');
assert.ok(!/<style/i.test(html), 'no <style> blocks');
for (const f of ['js/app.js', 'js/board.js', 'js/insight.js', 'js/duck.js', 'js/tourney.js', 'js/bughouse.js', 'js/classic.js', 'js/aureon.axrlen.js', 'js/bots.js', 'js/arena.js', 'js/uci.js', 'js/flags.js', 'js/axrlen-worker.js']) {
  const src = read(f);
  assert.ok(!/style="/.test(src), f + ': no style="" in generated markup');
  assert.ok(!/\beval\(|new Function\(/.test(src), f + ': no eval');
}
// New modes: allow-listed variant, roster and tournament fields; no prototype tricks.
{
  const su = sandbox.Store.sanitizeSetup({ mode: 'relay', variant: 'duck', roster: [['<b>x</b>', 'A', 'B', 'C', 'D', 'E'], 'nope'], tourney: '../../evil', tmatch: 'm1; drop' });
  assert.strictEqual(su.variant, 'standard', 'variants only for classic');
  assert.strictEqual(su.roster[0].length, 4, 'relay roster capped at 4');
  assert.ok(su.roster[0].every((n) => !/[<>]/.test(n)));
  assert.strictEqual(su.roster[1].length, 1);
  assert.strictEqual(su.tourney, 'evil');
  assert.strictEqual(su.tmatch, null);
  const p2 = sandbox.Store.sanitizeSetup({ mode: '__proto__', variant: 'constructor', players: [{ ctrl: 'toString' }] });
  assert.strictEqual(p2.mode, 'classic');
  assert.strictEqual(p2.variant, 'standard');
  assert.strictEqual(p2.players[0].ctrl, 'human');
  const hb = sandbox.Store.sanitizeSetup({ mode: 'handbrain', roster: [['a'], ['b', 'c', 'd']] });
  assert.strictEqual(hb.roster[0].length, 2, 'hand & brain needs two');
  assert.strictEqual(hb.roster[1].length, 2);
  const dk = sandbox.Store.sanitizeSetup({ mode: 'classic', variant: 'duck', fog: true });
  assert.strictEqual(dk.fog, false, 'no fog in duck chess');
}

const vercel = JSON.parse(read('vercel.json'));
// WebAssembly may be compiled only by the bundled Stockfish worker, which must be the audited build.
assert.deepStrictEqual(vercel.headers.filter((h) => JSON.stringify(h).includes('wasm-unsafe-eval')).map((h) => h.source), ['/js/vendor/stockfish/(.*)']);
for (const [f, sha] of [['js', '2ecba87750dc4dbd47085c1975610980f0cedba87ebab2e47a91f43ba5c3404c'], ['wasm', 'ee4f115bdb2d32cadf96cada104a05b5ec257d7ad6f57582190b49bc71f096de']]) {
  const file = 'js/vendor/stockfish/stockfish-19-lite-single.' + f;
  assert.strictEqual(crypto.createHash('sha256').update(fs.readFileSync(path.join(root, file))).digest('hex'), sha, file + ' changed: re-audit it');
}
const all = vercel.headers.find((h) => h.source === '/(.*)').headers;
const csp = all.find((h) => h.key === 'Content-Security-Policy').value;
assert.ok(!/unsafe-inline|unsafe-eval/.test(csp), 'CSP has no unsafe-*');
['frame-ancestors \'none\'', 'object-src \'none\'', 'base-uri \'none\''].forEach((d) => assert.ok(csp.includes(d), d));
['Strict-Transport-Security', 'X-Frame-Options', 'Referrer-Policy', 'Permissions-Policy', 'Cross-Origin-Opener-Policy'].forEach((k) =>
  assert.ok(all.some((h) => h.key === k), k));

console.log('security.test.js OK');
