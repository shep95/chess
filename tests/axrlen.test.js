const assert = require('assert');
const A = require('../js/aureon.axrlen.js');
const Chess = require('../js/vendor/chess.js').Chess;

// move generation: published perft counts
const PERFT = [
  [A.START, [20, 400, 8902, 197281]],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]]
];
for (const [fen, counts] of PERFT) {
  const p = new A.Position(fen);
  counts.forEach((n, i) => assert.strictEqual(p.perft(i + 1), n, fen + ' depth ' + (i + 1)));
  const k = [p.k1, p.k2];
  p.hash();
  assert.deepStrictEqual([p.k1, p.k2], k, 'incremental hash matches a fresh one');
}

// tactics
const e = new A.Engine({ ttBits: 16 });
assert.strictEqual(e.think({ fen: '6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1', depth: 4 }).move, 'd1d8', 'back-rank mate');
assert.strictEqual(e.think({ fen: 'r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4', depth: 4 }).move, 'h5f7', 'mate in one');
assert.strictEqual(e.think({ fen: '4k3/8/8/3q4/8/2N5/8/4K3 w - - 0 1', depth: 4 }).move, 'c3d5', 'takes the queen');
assert.strictEqual(e.think({ fen: '7k/8/6QK/8/8/8/8/8 b - - 0 1', depth: 2 }), null, 'stalemate has no move');

// every move in a whole self-play game is legal for chess.js
const game = new Chess(), moves = [];
for (let i = 0; i < 60 && !game.isGameOver(); i++) {
  const r = e.think({ moves, nodes: 4000 });
  assert.ok(game.move({ from: r.move.slice(0, 2), to: r.move.slice(2, 4), promotion: r.move[4] }), 'legal: ' + r.move);
  moves.push(r.move);
}

// the reading and the three paths
const r = e.think({ depth: 5, paths: true });
assert.deepStrictEqual(r.paths.map((p) => p.color), ['golden brown', 'white', 'red']);
assert.strictEqual(r.paths[0].move, r.move);
assert.ok(r.reading.archetype && r.reading.stage === 'childhood');
console.log('axrlen.test.js OK');
