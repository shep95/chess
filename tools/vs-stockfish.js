/* axrlen against the bundled Stockfish: node tools/vs-stockfish.js sf-max 10 500
 * or with each side budgeting its own clock (seconds+increment): ... sf-max 10 60+1 */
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
    const tc = /^([\d.]+)\+([\d.]+)$/.exec(ms), inc = tc ? tc[2] * 1000 : 0, left = tc ? [tc[1] * 1000, tc[1] * 1000] : null;
    let flag = '';
    while (!chess.isGameOver() && moves.length < 300) {
      const ours = (chess.turn() === 'w') === aWhite;
      const side = chess.turn() === 'w' ? 0 : 1, asked = Date.now();
      const job = left ? { moves, clockMs: left[side], incMs: inc, clock: { w: Math.round(left[0]), b: Math.round(left[1]), inc } } : { moves, timeMs: +ms };
      const r = ours ? runner.think({ ...job, bot: 'axrlen' })
        : await new Promise((done) => sf.think({ ...job, bot: level }, done));
      if (left) {
        left[side] -= Date.now() - asked;
        if (left[side] < 0) { flag = ours ? 'l' : 'w'; break; }
        left[side] += inc;
      }
      chess.move({ from: r.move.slice(0, 2), to: r.move.slice(2, 4), promotion: r.move[4] });
      moves.push(r.move);
    }
    const res = flag || (chess.isCheckmate() ? ((chess.turn() === 'b') === aWhite ? 'w' : 'l') : 'd');
    score[res]++;
    console.log(`game ${g} ${res} plies ${moves.length}${flag ? ' (time)' : ''} | axrlen vs ${level}: +${score.w} =${score.d} -${score.l}`);
  }
  child.kill();
})();
