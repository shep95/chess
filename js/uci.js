/*
 * Talks UCI to the bundled Stockfish 19 (GPL-3.0, js/vendor/stockfish/).
 * UCI.create(post) takes a function that sends one line to the engine and returns
 * { think(job, done), line(text) }; feed every line the engine prints into line().
 */
(function (root) {
  'use strict';

  // null = full strength; numbers are Stockfish's own UCI_Elo setting.
  var LEVELS = { 'sf-max': null, 'sf-2600': 2600, 'sf-2000': 2000, 'sf-1600': 1600, 'sf-1320': 1320 };

  function create(post) {
    var waiting = null;
    post('uci');
    return {
      think: function (job, done) {
        var elo = LEVELS[job.bot];
        waiting = done;
        post('setoption name UCI_LimitStrength value ' + (elo ? 'true' : 'false'));
        if (elo) post('setoption name UCI_Elo value ' + elo);
        post('position ' + (job.startFen ? 'fen ' + job.startFen : 'startpos') +
          (job.moves && job.moves.length ? ' moves ' + job.moves.join(' ') : ''));
        // with a clock the engine manages its own time; otherwise it gets a fixed time per move
        post(job.clock ? 'go wtime ' + job.clock.w + ' btime ' + job.clock.b + ' winc ' + job.clock.inc + ' binc ' + job.clock.inc
          : 'go movetime ' + Math.max(50, job.timeMs || 500));
      },
      line: function (text) {
        var m = /^bestmove\s+([a-h][1-8][a-h][1-8][qrbn]?)/.exec(String(text));
        if (!m || !waiting) return;
        var done = waiting;
        waiting = null;
        done({ move: m[1] });
      }
    };
  }

  var api = { LEVELS: LEVELS, create: create };
  root.UCI = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
