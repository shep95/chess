// Run: node tests/classic.test.js
const assert = require('assert');
global.ChessJS = require('../js/vendor/chess.js');
const ClassicGame = require('../js/classic.js');

let g = new ClassicGame();
assert.strictEqual(g.legalMovesFrom(4, 1).length, 2); // e2
// Scholar's mate
[[[4,1],[4,3]],[[4,6],[4,4]],[[5,0],[2,3]],[[1,7],[2,5]],[[3,0],[7,4]],[[6,7],[5,5]],[[7,4],[5,6]]]
  .forEach(([f,t]) => assert.ok(g.move(f,t)));
assert.ok(g.isOver());
assert.deepStrictEqual(g.result().winners, [0]);
assert.strictEqual(g.history[g.history.length-1].san, 'Qxf7#');
console.log(g.pgn({ White: 'A', Black: 'B' }));
assert.ok(/1-0$/.test(g.pgn()));

// Undo + serialize
g.undo();
assert.ok(!g.isOver());
const g2 = ClassicGame.deserialize(JSON.parse(JSON.stringify(g.serialize())));
assert.strictEqual(g2.fen(), g.fen());

// Resign / timeout with insufficient material
g = new ClassicGame();
g.forfeit(0, 'resign');
assert.deepStrictEqual(g.result().winners, [1]);
g.undo(); assert.ok(!g.isOver());

// Engine finds mate in one and plays legal moves
g = new ClassicGame({ startFen: '6k1/5ppp/8/8/8/8/8/R5K1 w - - 0 1' });
const m = g.bestMove(3);
assert.deepStrictEqual([m.from, m.to], [[0,0],[0,7]]);
// Odds
g = new ClassicGame({ odds: 'queen' });
assert.strictEqual(g.pieceAt(3, 0), null);
// Engine vs engine short game
g = new ClassicGame();
let t = Date.now();
for (let i = 0; i < 30 && !g.isOver(); i++) { const b = g.bestMove(2); assert.ok(g.move(b.from, b.to, b.promo)); }
console.log('30 plies level 2 in', Date.now() - t, 'ms;', g.history.map(h=>h.san).join(' '));
t = Date.now(); const h = g.bestMove(4); console.log('level 4 move', JSON.stringify(h), Date.now() - t, 'ms');
// PGN import
const imp = ClassicGame.fromPgn('[White "x"]\n\n1. e4 e5 2. Nf3 Nc6 3. Bb5 *');
assert.strictEqual(imp.game.plyCount(), 5);
console.log('classic.test.js OK');
