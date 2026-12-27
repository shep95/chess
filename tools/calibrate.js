/* How often does the opponent play what axrlen expects? node tools/calibrate.js sf-2000 4 500 */
'use strict';
const path = require('path');
const { spawn } = require('child_process');
const readline = require('readline');
const Chess = require('../js/vendor/chess.js').Chess;
const Axrlen = require('../js/aureon.axrlen.js');
const Bots = require('../js/bots.js');
const UCI = require('../js/uci.js');

const [level = 'sf-2000', games = '4', ms = '500'] = process.argv.slice(2);
const child = spawn(process.execPath, [path.join(__dirname, '../js/vendor/stockfish/stockfish-19-lite-single.js')]);
const sf = UCI.create((l) => child.stdin.write(l + '\n'));
readline.createInterface({ input: child.stdout }).on('line', (l) => sf.line(l));

(async () => {
  const runner = Bots.create();
  for (let g = 0; g < +games; g++) {
    const chess = new Chess(), moves = [], aWhite = g % 2 === 0;
    while (!chess.isGameOver() && moves.length < 160) {
      const ours = (chess.turn() === 'w') === aWhite;
      let r;
      if (ours) r = runner.think({ bot: 'axrlen', moves, timeMs: +ms });
      else {
        const p = runner.predict({ moves, timeMs: 400 });
        r = await new Promise((done) => sf.think({ bot: level, moves, timeMs: +ms }, done));
        console.log(JSON.stringify({ actual: r.move, row: p.moves.map((e) => [e.move, e.score]) }));
      }
      chess.move({ from: r.move.slice(0, 2), to: r.move.slice(2, 4), promotion: r.move[4] });
      moves.push(r.move);
    }
  }
  child.kill();
})();
