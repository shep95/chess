'use strict';
var assert = require('assert');
var BM = require('../js/bughouse.js');

function xy(s) { return [s.charCodeAt(0) - 97, parseInt(s.slice(1), 10) - 1]; }
function mv(m, b, f, t, promo) { var r = m.move(b, xy(f), xy(t), promo); assert(r, 'move ' + 'AB'[b] + ' ' + f + t); return r; }

// Boards run independently; captures go to the partner (other board, opposite colour)
var m = new BM();
mv(m, 0, 'e2', 'e4');
assert.strictEqual(m.turn(0), 'b');
assert.strictEqual(m.turn(1), 'w', 'board B is untouched');
mv(m, 1, 'd2', 'd4');
mv(m, 0, 'd7', 'd5');
var r = mv(m, 0, 'e4', 'd5'); // A-White takes a pawn
assert.strictEqual(r.captured, 'p');
assert.strictEqual(m.pockets[1].b.p, 1, 'B-Black (partner of A-White) receives the pawn');
assert.strictEqual(m.pockets[0].w.p, 0);
assert.strictEqual(BM.TEAM_OF_SEAT[r.seat], BM.TEAM_OF_SEAT[3]);

// Dropping: only on empty squares, never pawns on the first/last rank, never into self-check
mv(m, 1, 'e7', 'e5'); // Black's reply on B
assert.strictEqual(m.turn(1), 'w');
mv(m, 1, 'g1', 'f3');
var targets = m.dropTargets(1, 'p');
assert(targets.length > 0);
assert(targets.every(function (t) { return t[1] > 0 && t[1] < 7; }), 'no pawn drops on rank 1/8');
assert(!targets.some(function (t) { return t[0] === 4 && t[1] === 4; }), 'occupied e5 excluded');
assert.strictEqual(m.dropTargets(1, 'q').length, 0, 'nothing to drop');
assert(!m.drop(1, 'p', xy('e5')));
r = m.drop(1, 'p', xy('d6'));
assert(r && r.san === '@d6');
assert.strictEqual(m.pockets[1].b.p, 0);
assert.strictEqual(m.turn(1), 'w', 'drop passes the turn');
assert.strictEqual(m.pieceAt(1, 3, 5).t, 'p');

// Promoted pieces go back to the partner as pawns
m = new BM();
var b0 = m.boards[0];
b0.load('4k3/1P6/8/8/8/8/8/4K3 w - - 0 1');
mv(m, 0, 'b7', 'b8', 'q');
assert(m.promoted[0].b8);
mv(m, 0, 'e8', 'd7');
mv(m, 0, 'b8', 'b5');
assert(m.promoted[0].b5 && !m.promoted[0].b8, 'promotion mark follows the piece');
b0.load(b0.fen().replace(' w ', ' b '));
// Black king captures the promoted queen
var kb = m.boards[0];
kb.load('8/8/8/1Q6/2k5/8/8/4K3 b - - 0 1');
m.promoted[0] = { b5: true };
r = mv(m, 0, 'c4', 'b5');
assert.strictEqual(r.captured, 'p');
assert.strictEqual(m.pockets[1].w.p, 1, 'B-White gets a pawn, not a queen');

// A check that a drop can block is not mate
m = new BM();
m.boards[0].load('k7/8/8/8/8/8/7r/K6r w - - 0 1'); // rooks on h1/h2: mate on a plain board
assert(m.boards[0].isCheckmate());
// give White on A a knight in pocket and check the state machine
m.pockets[0].w.n = 1;
assert.strictEqual(m._boardState(0), 'play', 'a knight can block on b1..g1');
m.pockets[0].w.n = 0;
assert.strictEqual(m._boardState(0), 'mate');

// Drop mate ends the match for the right team
m = new BM();
m.boards[1].load('6k1/5ppp/8/8/8/8/8/K7 w - - 0 1');
m.pockets[1].w.r = 1;
r = m.drop(1, 'r', xy('e8'));
assert(r && /#$/.test(r.san));
assert(m.isOver());
assert.strictEqual(m.result.team, BM.TEAM_OF_SEAT[2], 'B-White\'s team wins');
assert(!m.move(0, xy('e2'), xy('e4')), 'nothing moves after the match ends');

// Forfeit / flag
m = new BM();
m.forfeit(1, 'time');
assert.strictEqual(m.result.team, 0);
m = new BM();
m.agreeDraw();
assert.strictEqual(m.result.team, null);

// Export text
m = new BM();
mv(m, 0, 'e2', 'e4'); mv(m, 1, 'd2', 'd4');
assert(/A e4/.test(m.text(['a', 'b', 'c', 'd'])));
console.log('bughouse.test.js OK');
