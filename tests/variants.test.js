/* Rule tests for the 1v1 variants. */
global.window = global;
global.ChessJS = require('../js/vendor/chess.js');
const assert = require('assert');
const ClassicGame = require('../js/classic.js');
const S = (s) => [s.charCodeAt(0) - 97, +s[1] - 1];
const play = (g, list) => list.forEach(([f, t, p]) => assert.ok(g.move(S(f), S(t), p), 'move ' + f + t));

// ---- Three-Check
let g = new ClassicGame({ variant: 'threecheck' });
play(g, [['e2', 'e4'], ['f7', 'f6'], ['d1', 'h5'], ['g7', 'g6'], ['h5', 'g6'], ['h7', 'g6'], ['f1', 'c4'], ['g8', 'h6'], ['c4', 'g8'], ['h8', 'g8']]);
assert.strictEqual(g.checksBy(0), 2);
assert.ok(!g.isOver());
play(g, [['b1', 'c3'], ['a7', 'a6'], ['c3', 'd5'], ['a6', 'a5'], ['d5', 'c7']]);
assert.strictEqual(g.checksBy(0), 3);
assert.deepStrictEqual(g.result().winners, [0]);
assert.strictEqual(g.result().reason, 'three checks');
g.undo(); assert.ok(!g.isOver(), 'undo clears the win');

// ---- King of the Hill
g = new ClassicGame({ variant: 'koth', startFen: '8/8/8/8/8/2K5/8/7k w - - 0 1' });
play(g, [['c3', 'd4']]);
assert.deepStrictEqual(g.result().winners, [0]);
assert.strictEqual(g.result().reason, 'king of the hill');
g = new ClassicGame({ variant: 'koth', startFen: '8/8/8/8/8/2K5/8/7k w - - 0 1' });
const bm = g.bestMove(1, 200);
assert.deepStrictEqual([bm.from, bm.to], [S('c3'), S('d4')], 'bot walks onto the hill');

// ---- Armageddon: a draw goes to Black
g = new ClassicGame({ variant: 'armageddon' });
g.agreeDraw();
assert.deepStrictEqual(g.result().winners, [1]);
assert.ok(/Black/.test(g.result().reason));
g = new ClassicGame({ variant: 'armageddon', startFen: '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1' });
assert.deepStrictEqual(g.result().winners, [1], 'stalemate counts for Black');

// ---- Dice: only the rolled type may move; the roll always has a legal move
g = new ClassicGame({ variant: 'dice' });
let seq = g.rollDie(() => 0.2); // face 2 = knight
assert.strictEqual(g.die, 'n'); assert.deepStrictEqual(seq, ['n']);
assert.strictEqual(g.legalMovesFrom(...S('e2')).length, 0, 'pawn locked on a knight roll');
assert.ok(!g.move(S('e2'), S('e4')));
assert.strictEqual(g.legalMovesFrom(...S('g1')).length, 2);
assert.ok(g.move(S('g1'), S('f3')));
assert.strictEqual(g.die, null);
let i = 0; const rolls = [0.99, 0.7, 0.05]; // king, queen (no moves), then pawn
seq = g.rollDie(() => rolls[i++]);
assert.deepStrictEqual(seq, ['k', 'q', 'p']); assert.strictEqual(g.die, 'p');
const saved = JSON.parse(JSON.stringify(g.serialize()));
const g2 = ClassicGame.deserialize(saved);
assert.strictEqual(g2.die, 'p'); assert.strictEqual(g2.plyCount(), 1);
assert.ok(g2.bestMove(1, 100), 'bot finds a move for the roll');

// ---- Chess960
for (let k = 0; k < 200; k++) {
  const fen = ClassicGame.random960();
  const back = fen.split('/')[0];
  const b = back.indexOf('b'), b2 = back.lastIndexOf('b');
  assert.ok((b + b2) % 2 === 1, 'bishops on opposite colours: ' + back);
  const r1 = back.indexOf('r'), kk = back.indexOf('k'), r2 = back.lastIndexOf('r');
  assert.ok(r1 < kk && kk < r2, 'king between rooks: ' + back);
}
// Standard-looking 960 start: castle by moving the king onto its rook.
g = new ClassicGame({ variant: 'chess960', startFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w - - 0 1' });
play(g, [['g1', 'f3'], ['g8', 'f6'], ['e2', 'e3'], ['e7', 'e6'], ['f1', 'e2'], ['f8', 'e7']]);
const km = g.legalMovesFrom(...S('e1')).filter((m) => m.castle).map((m) => m.to.join());
assert.ok(km.includes(S('h1').join()) && km.includes(S('g1').join()), 'castle targets offered');
let rec = g.move(S('e1'), S('h1'));
assert.strictEqual(rec.san, 'O-O');
assert.strictEqual(g.pieceAt(...S('g1')).t, 'k'); assert.strictEqual(g.pieceAt(...S('f1')).t, 'r');
assert.strictEqual(g.turn(), 1);
rec = g.move(S('e8'), S('g8')); // by destination square
assert.strictEqual(rec.san, 'O-O');
assert.strictEqual(g.pieceAt(...S('g8')).t, 'k');
assert.ok(g.legalMovesFrom(...S('g1')).every((m) => !m.castle), 'rights gone after castling');
g.undo(); g.undo();
assert.strictEqual(g.pieceAt(...S('e1')).t, 'k', 'undo restores the king');
assert.ok(g.legalMovesFrom(...S('e1')).some((m) => m.castle), 'undo restores the rights');
// A real 960 position: king b1, rooks a1/h1; queenside castle swaps into c1/d1.
g = new ClassicGame({ variant: 'chess960', startFen: 'rkbbnnqr/pppppppp/8/8/8/8/PPPPPPPP/RKBBNNQR w - - 0 1' });
assert.ok(g.legalMovesFrom(...S('b1')).every((m) => !m.castle), 'blocked: c1/d1 occupied');
g = new ClassicGame({ variant: 'chess960', startFen: 'rk4nr/pppppppp/8/8/8/8/PPPPPPPP/RK4NR w - - 0 1' });
rec = g.move(S('b1'), S('a1'));
assert.strictEqual(rec.san, 'O-O-O');
assert.strictEqual(g.pieceAt(...S('c1')).t, 'k'); assert.strictEqual(g.pieceAt(...S('d1')).t, 'r');
assert.strictEqual(g.pieceAt(...S('a1')), null);
// Cannot castle through an attacked square.
g = new ClassicGame({ variant: 'chess960', startFen: '4k3/8/8/8/8/8/5r2/4K2R w - - 0 1' });
g.rights = { w: { k: 7, q: null }, b: { k: null, q: null } }; g.rightsStack = [JSON.stringify(g.rights)];
assert.ok(g.legalMovesFrom(...S('e1')).every((m) => !m.castle), 'f1 attacked');
// Save / load / PGN
g = new ClassicGame({ variant: 'chess960', startFen: 'rk4nr/pppppppp/8/8/8/8/PPPPPPPP/RK4NR w - - 0 1' });
g.move(S('b1'), S('a1')); g.move(S('a7'), S('a6'));
const g3 = ClassicGame.deserialize(JSON.parse(JSON.stringify(g.serialize())));
assert.strictEqual(g3.fen(), g.fen());
assert.ok(/\[Variant "Chess960"\]/.test(g.pgn({ White: 'A' })) && /1\. O-O-O a6/.test(g.pgn()));
assert.ok(new ClassicGame({ variant: 'chess960' }).bestMove(1, 100));

console.log('variants.test.js OK');
