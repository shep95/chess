// Run: node tests/four.test.js
const assert = require('assert');
const FourGame = require('../js/four.js');

// Initial position: 64 pieces, each seat has 20 legal moves (16 pawn + 4 knight).
let g = new FourGame({ mode: 'ffa' });
let count = 0;
for (let y = 0; y < 14; y++) for (let x = 0; x < 14; x++) if (g.pieceAt(x, y)) count++;
assert.strictEqual(count, 64);
for (let s = 0; s < 4; s++) assert.strictEqual(g._legalMoves(g.state.board, s).length, 20, 'seat ' + s);
assert.strictEqual(g.isValid(0, 0), false);
assert.strictEqual(g.isValid(3, 0), true);
assert.deepStrictEqual(g.pieceAt(7, 0), { t: 'k', o: 0, dead: false });   // Red king h1
assert.deepStrictEqual(g.pieceAt(0, 6), { t: 'k', o: 1, dead: false });   // Blue king a7
assert.deepStrictEqual(g.pieceAt(6, 13), { t: 'k', o: 2, dead: false });  // Yellow king g14
assert.deepStrictEqual(g.pieceAt(13, 7), { t: 'k', o: 3, dead: false });  // Green king n8

// Turn order and undo.
assert.ok(g.move([7, 1], [7, 3]));
assert.strictEqual(g.turn(), 1);
assert.ok(g.undo());
assert.strictEqual(g.turn(), 0);
assert.strictEqual(g.pieceAt(7, 1).t, 'p');

// Random games must terminate without exceptions and keep invariants.
function randomGame(mode, seed) {
  let game = new FourGame({ mode });
  let r = seed;
  const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
  for (let i = 0; i < 1500 && !game.isOver(); i++) {
    const moves = game.allLegalMoves();
    assert.ok(moves.length > 0, 'side to move must have a move');
    const m = moves[Math.floor(rnd() * moves.length)];
    const rec = game.move(m.from, m.to, 'q');
    assert.ok(rec, 'legal move accepted');
    // mover's own king never left in check
    assert.ok(!game._inCheck(game.state.board, rec.seat) || !game.state.alive[rec.seat]);
  }
  return game;
}
let ended = 0;
for (let i = 1; i <= 20; i++) {
  const gm = randomGame(i % 2 ? 'ffa' : 'teams', i * 7919);
  if (gm.isOver()) ended++;
}
console.log('random games that finished:', ended, '/ 20');

// Bot vs bot games.
for (let i = 0; i < 4; i++) {
  let b = new FourGame({ mode: i % 2 ? 'teams' : 'ffa' });
  let plies = 0;
  while (!b.isOver() && plies < 800) {
    const m = b.botMove(2);
    assert.ok(b.move(m.from, m.to, m.promo), 'bot move legal');
    plies++;
  }
  console.log('bot game', i, b.mode, 'plies', plies, 'over', b.isOver(), JSON.stringify(b.state.result), 'score', b.state.score.join(','));
}

// Castling: clear Red's kingside and castle.
g = new FourGame({ mode: 'ffa' });
g.state.board[0 * 14 + 8] = null; g.state.board[0 * 14 + 9] = null;
const km = g.legalMovesFrom(7, 0).filter(m => m.castle);
assert.strictEqual(km.length, 1);
g.move([7, 0], [9, 0]);
assert.strictEqual(g.pieceAt(9, 0).t, 'k');
assert.strictEqual(g.pieceAt(8, 0).t, 'r');
assert.strictEqual(g.history[0].san, 'O-O');

// Serialize round-trip (replay based), including a forfeit.
g = new FourGame({ mode: "ffa" });
for (let i = 0; i < 12; i++) { const m = g.botMove(2); g.move(m.from, m.to, m.promo); }
g.forfeit(g.turn(), 'resign');
const g2 = FourGame.deserialize(JSON.parse(JSON.stringify(g.serialize())));
assert.strictEqual(g2.turn(), g.turn());
assert.deepStrictEqual(g2.state.board, g.state.board);
assert.deepStrictEqual(g2.state.alive, g.state.alive);
assert.strictEqual(g2.plyCount(), g.plyCount());
console.log('four.test.js OK');
