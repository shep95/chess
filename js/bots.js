/*
 * One interface over every 1v1 bot, shared by the worker, the arena and the match tool.
 * A job is { id, bot, moves: ['e2e4', ...], startFen, timeMs }.
 */
(function (root) {
  'use strict';

  var Axrlen = root.AureonAxrlen || (typeof require !== 'undefined' ? require('./aureon.axrlen.js') : null);
  var Classic = root.ClassicGame || (typeof require !== 'undefined' ? require('./classic.js') : null);

  var LIST = [
    { id: 'axrlen', name: 'sharma aureon elion' },
    { id: 'axrlen-style', name: 'sharma aureon elion, archetype-weighted' },
    { id: 'sf-max', name: 'Stockfish 19' },
    { id: 'sf-2600', name: 'Stockfish 19 (set to 2600)' },
    { id: 'sf-2000', name: 'Stockfish 19 (set to 2000)' },
    { id: 'sf-1600', name: 'Stockfish 19 (set to 1600)' },
    { id: 'aurum4', name: 'Aurum Master' },
    { id: 'aurum3', name: 'Aurum Club' },
    { id: 'aurum2', name: 'Aurum Casual' },
    { id: 'aurum1', name: 'Aurum Beginner' }
  ];

  function xy(s) { return [s.charCodeAt(0) - 97, +s[1] - 1]; }
  function sq(p) { return 'abcdefgh'[p[0]] + (p[1] + 1); }

  function create() {
    var engines = {};
    return {
      predict: function (job) {
        var e = engines.predict || (engines.predict = new Axrlen.Engine({}));
        return e.predict({ fen: job.startFen, moves: job.moves, timeMs: job.timeMs });
      },
      think: function (job) {
        if (job.bot === 'axrlen' || job.bot === 'axrlen-style') {
          var e = engines[job.bot] || (engines[job.bot] = new Axrlen.Engine({ archetype: job.bot === 'axrlen-style' }));
          return e.think({ clockMs: job.clockMs, incMs: job.incMs, fen: job.startFen, moves: job.moves, timeMs: job.paths && job.timeMs ? job.timeMs * 0.8 : job.timeMs, nodes: job.nodes, paths: job.paths });
        }
        var level = +String(job.bot).replace('aurum', '') || 2;
        var g = new Classic({ startFen: job.startFen });
        (job.moves || []).forEach(function (m) { g.move(xy(m.slice(0, 2)), xy(m.slice(2, 4)), m[4]); });
        var mv = g.bestMove(level, job.timeMs);
        return mv ? { move: sq(mv.from) + sq(mv.to) + (mv.promo || '') } : null;
      }
    };
  }

  var api = { LIST: LIST, create: create };
  root.AurumBots = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
