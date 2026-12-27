/* Plays two bots against each other: node tools/match.js axrlen aurum4 20 500 */
'use strict';
const Chess = require('../js/vendor/chess.js').Chess;
const Bots = require('../js/bots.js');

const [a = 'axrlen', b = 'aurum4', games = '10', ms = '500', first = '0'] = process.argv.slice(2);
const OPENINGS = [
  'e2e4 e7e5 g1f3 b8c6', 'd2d4 d7d5 c2c4 e7e6', 'e2e4 c7c5 g1f3 d7d6', 'd2d4 g8f6 c2c4 g7g6',
  'c2c4 e7e5 b1c3 g8f6', 'e2e4 e7e6 d2d4 d7d5', 'g1f3 d7d5 g2g3 g8f6', 'e2e4 c7c6 d2d4 d7d5',
  'd2d4 d7d5 g1f3 g8f6', 'e2e4 d7d6 d2d4 g8f6', 'e2e4 e7e5 f1c4 g8f6', 'd2d4 f7f5 g2g3 g8f6',
  'e2e4 g7g6 d2d4 f8g7', 'd2d4 d7d5 c2c4 c7c6', 'e2e4 c7c5 b1c3 b8c6', 'c2c4 c7c5 g1f3 g8f6',
  'e2e4 d7d5 e4d5 d8d5', 'd2d4 g8f6 c2c4 e7e6', 'g1f3 g8f6 c2c4 b7b6', 'e2e4 e7e5 g1f3 g8f6'
];
const score = { w: 0, d: 0, l: 0 };
const runner = Bots.create();
for (let g = +first; g < +first + +games; g++) {
  const chess = new Chess(), moves = [], aWhite = g % 2 === 0;
  for (const m of OPENINGS[Math.floor(g / 2) % OPENINGS.length].split(' ')) {
    chess.move({ from: m.slice(0, 2), to: m.slice(2, 4) });
    moves.push(m);
  }
  while (!chess.isGameOver() && moves.length < 300) {
    const bot = (chess.turn() === 'w') === aWhite ? a : b;
    const r = runner.think({ bot, moves, timeMs: +ms });
    chess.move({ from: r.move.slice(0, 2), to: r.move.slice(2, 4), promotion: r.move[4] });
    moves.push(r.move);
  }
  let res = 'd';
  if (chess.isCheckmate()) res = (chess.turn() === 'b') === aWhite ? 'w' : 'l';
  score[res]++;
  console.log(`game ${g} ${res} plies ${moves.length} | ${a} vs ${b}: +${score.w} =${score.d} -${score.l}`);
}
