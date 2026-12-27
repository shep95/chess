/* Any bot against any bot, Stockfish included: node tools/ladder.js a b games ms */
'use strict';
const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');
const Chess = require('../js/vendor/chess.js').Chess;
const Bots = require('../js/bots.js');
const UCI = require('../js/uci.js');

const [a = 'axrlen', b = 'sf-2000', games = '8', ms = '300'] = process.argv.slice(2);
const OPENINGS = ['e2e4 e7e5 g1f3 b8c6', 'd2d4 d7d5 c2c4 e7e6', 'e2e4 c7c5 g1f3 d7d6', 'd2d4 g8f6 c2c4 g7g6',
  'c2c4 e7e5 b1c3 g8f6', 'e2e4 e7e6 d2d4 d7d5', 'g1f3 d7d5 g2g3 g8f6', 'e2e4 c7c6 d2d4 d7d5',
  'd2d4 d7d5 g1f3 g8f6', 'e2e4 d7d6 d2d4 g8f6', 'e2e4 e7e5 f1c4 g8f6', 'd2d4 f7f5 g2g3 g8f6',
  'e2e4 g7g6 d2d4 f8g7', 'd2d4 d7d5 c2c4 c7c6', 'e2e4 c7c5 b1c3 b8c6', 'c2c4 c7c5 g1f3 g8f6'];
let child = null, sf = null;
const runner = Bots.create();
function ask(bot, moves) {
  if (!bot.startsWith('sf-')) return runner.think({ bot, moves, timeMs: +ms });
  if (!child) {
    child = spawn(process.execPath, [path.join(__dirname, '../js/vendor/stockfish/stockfish-19-lite-single.js')]);
    sf = UCI.create((l) => child.stdin.write(l + '\n'));
    readline.createInterface({ input: child.stdout }).on('line', (l) => sf.line(l));
  }
  return new Promise((done) => sf.think({ bot, moves, timeMs: +ms }, done));
}
(async () => {
  const score = { w: 0, d: 0, l: 0 };
  for (let g = 0; g < +games; g++) {
    const chess = new Chess(), moves = [], aWhite = g % 2 === 0;
    for (const m of OPENINGS[Math.floor(g / 2) % OPENINGS.length].split(' ')) { chess.move({ from: m.slice(0, 2), to: m.slice(2, 4) }); moves.push(m); }
    while (!chess.isGameOver() && moves.length < 240) {
      const r = await ask((chess.turn() === 'w') === aWhite ? a : b, moves);
      chess.move({ from: r.move.slice(0, 2), to: r.move.slice(2, 4), promotion: r.move[4] });
      moves.push(r.move);
    }
    score[chess.isCheckmate() ? ((chess.turn() === 'b') === aWhite ? 'w' : 'l') : 'd']++;
    console.log(`${a} vs ${b} after ${g + 1}: +${score.w} =${score.d} -${score.l}`);
  }
  if (child) child.kill();
})();
