'use strict';
var assert = require('assert');
var DuckGame = require('../js/duck.js');

function xy(s) { return [s.charCodeAt(0) - 97, parseInt(s.slice(1), 10) - 1]; }
function play(g, from, to, duck) {
  var r = g.move(xy(from), xy(to));
  assert(r, 'move ' + from + to);
  if (g.phase === 'duck') assert(g.placeDuck.apply(g, xy(duck)), 'duck ' + duck);
  return r;
}

// Basic two-part turn
var g = new DuckGame();
assert.strictEqual(g.legalMovesFrom(4, 1).length, 2);
var r = g.move(xy('e2'), xy('e4'));
assert.strictEqual(g.phase, 'duck');
assert.strictEqual(g.turn(), 0, 'turn stays during duck phase');
assert.strictEqual(g.legalMovesFrom(3, 1).length, 0, 'no piece moves while placing duck');
assert(!g.placeDuck(4, 3), 'cannot drop on a piece');
assert(g.placeDuck(4, 4));
assert.strictEqual(r.san, 'e4@e5');
assert.strictEqual(g.turn(), 1);
assert.strictEqual(g.pieceAt(4, 4).t, 'd');
assert.strictEqual(g.legalMovesFrom(4, 6).length, 1, 'e-pawn double step blocked by duck');
assert(!g.duckTargets().length);
play(g, 'd7', 'd5', 'e4'.replace('e4', 'h3'));
// duck must move to another empty square: its own square is not empty
g.move(xy('g1'), xy('f3'));
assert(!g.duckTargets().some(function (d) { return d[0] === 7 && d[1] === 2; }), 'duck cannot stay');
// undo during duck phase only cancels the half move
assert(g.undo());
assert.strictEqual(g.phase, 'move');
assert.strictEqual(g.pieceAt(6, 0).t, 'n');
assert.strictEqual(g.plyCount(), 2);
assert(g.undo());
assert.strictEqual(g.plyCount(), 1);
assert.strictEqual(g.pieceAt(4, 4).t, 'd', 'duck back on e5');

// King capture wins; no check rule (moving into attack is allowed)
g = new DuckGame();
play(g, 'e2', 'e4', 'a3');
play(g, 'f7', 'f6', 'a6');
play(g, 'd1', 'h5', 'a4');
assert.deepStrictEqual(g.kingInCheck(), [xy('e8')], 'king shown en prise');
play(g, 'a7', 'a5', 'b4'); // black ignores the threat
r = g.move(xy('h5'), xy('e8'));
assert(r && r.captured.t === 'k');
assert.strictEqual(g.phase, 'move');
assert.deepStrictEqual(g.result().winners, [0]);
assert(g.isOver());
assert(g.undo());
assert(!g.isOver());

// Castling ignores attacks but needs empty squares (duck blocks)
g = new DuckGame();
play(g, 'g1', 'f3', 'a3'); play(g, 'a7', 'a6', 'b3');
play(g, 'g2', 'g3', 'c3'); play(g, 'b7', 'b6', 'd3');
play(g, 'f1', 'g2', 'h3'); play(g, 'c7', 'c6', 'g1');
assert(!g.legalMovesFrom(4, 0).some(function (m) { return m.castle; }), 'duck on g1 blocks castling');
play(g, 'e2', 'e3', 'a4'); play(g, 'd7', 'd6', 'b4');
r = g.move(xy('e1'), xy('g1'));
assert(r && r.san === 'O-O');
g.placeDuck(7, 3);
assert.strictEqual(g.pieceAt(5, 0).t, 'r');
assert.strictEqual(g.pieceAt(6, 0).t, 'k');

// Serialize / deserialize / pgn / fen
var d = JSON.parse(JSON.stringify(g.serialize()));
var g2 = DuckGame.deserialize(d);
assert.strictEqual(g2.fen(), g.fen());
assert(/\*/.test(g.fen()));
assert(/Duck Chess/.test(g.pgn({ White: 'A' })));
assert(/O-O@h4/.test(g.pgn()));
// viewAt
var v = g.viewAt(1);
assert.strictEqual(v.pieceAt(5, 2).t, 'n');
assert.strictEqual(v.pieceAt(0, 2).t, 'd');

// Bot: takes a free king, otherwise returns a full move with a duck
g = new DuckGame();
play(g, 'e2', 'e4', 'a3'); play(g, 'f7', 'f6', 'a6'); play(g, 'd1', 'h5', 'a4'); play(g, 'a7', 'a5', 'b4');
var bm = g.bestMove(1);
assert.deepStrictEqual([bm.from, bm.to], [xy('h5'), xy('e8')]);
g = new DuckGame();
for (var i = 0; i < 30 && !g.isOver(); i++) {
  var t0 = Date.now();
  bm = g.bestMove(i % 2 ? 3 : 2);
  assert(Date.now() - t0 < 3000, 'bot fast enough');
  assert(g.move(bm.from, bm.to, bm.promo), 'bot move legal');
  if (g.phase === 'duck') assert(g.placeDuck(bm.duck[0], bm.duck[1]), 'bot duck legal');
}
// a defending bot blocks a queen threat to its king with the duck or moves
g = new DuckGame();
play(g, 'e2', 'e4', 'a3'); play(g, 'f7', 'f6', 'a6'); play(g, 'd1', 'h5', 'a4');
bm = g.bestMove(4);
g.move(bm.from, bm.to, bm.promo); g.placeDuck(bm.duck[0], bm.duck[1]);
assert(!g.legalMovesFrom(7, 4).some(function (m) { return m.to[0] === 4 && m.to[1] === 7; }), 'bot defends its king');

// Resign / draw
g = new DuckGame();
g.move(xy('e2'), xy('e4'));
g.forfeit(0, 'resign');
assert.deepStrictEqual(g.result().winners, [1]);
assert.strictEqual(g.pieceAt(4, 1).t, 'p', 'pending move cancelled by resign');
assert(g.undo()); assert(!g.isOver());
console.log('duck.test.js OK');
