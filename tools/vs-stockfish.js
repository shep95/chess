/* axrlen against the bundled Stockfish: node tools/vs-stockfish.js sf-max 10 500 */
'use strict';
const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');
const Chess = require('../js/vendor/chess.js').Chess;
const Bots = require('../js/bots.js');
const UCI = require('../js/uci.js');

const [level = 'sf-max', games = '10', ms = '500'] = process.argv.slice(2);
const child = spawn(process.execPath, [path.join(__dirname, '../js/vendor/stockfish/stockfish-19-lite-single.js')]);
const sf = UCI.create((l) => child.stdin.write(l + '\n'));
readline.createInterface({ input: child.stdout }).on('line', (l) => sf.line(l));
const OPENINGS = ['e2e4 e7e5 g1f3 b8c6', 'd2d4 d7d5 c2c4 e7e6', 'e2e4 c7c5 g1f3 d7d6', 'd2d4 g8f6 c2c4 g7g6',
  'c2c4 e7e5 b1c3 g8f6', 'e2e4 e7e6 d2d4 d7d5', 'g1f3 d7d5 g2g3 g8f6', 'e2e4 c7c6 d2d4 d7d5'];

(async () => {
  const runner = Bots.create(), score = { w: 0, d: 0, l: 0 };
  for (let g = 0; g < +games; g++) {
    const chess = new Chess(), moves = [], aWhite = g % 2 === 0;
    for (const m of OPENINGS[Math.floor(g / 2) % OPENINGS.length].split(' ')) { chess.move({ from: m.slice(0, 2), to: m.slice(2, 4) }); moves.push(m); }
    while (!chess.isGameOver() && moves.length < 300) {
      const ours = (chess.turn() === 'w') === aWhite;
      const r = ours ? runner.think({ bot: 'axrlen', moves, timeMs: +ms })
        : await new Promise((done) => sf.think({ bot: level, moves, timeMs: +ms }, done));
      chess.move({ from: r.move.slice(0, 2), to: r.move.slice(2, 4), promotion: r.move[4] });
      moves.push(r.move);
    }
    const res = chess.isCheckmate() ? ((chess.turn() === 'b') === aWhite ? 'w' : 'l') : 'd';
    score[res]++;
    console.log(`game ${g} ${res} plies ${moves.length} | axrlen vs ${level}: +${score.w} =${score.d} -${score.l}`);
  }
  child.kill();
})();
