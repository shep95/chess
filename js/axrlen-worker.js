/* Runs a bot off the main thread so the board never freezes. */
/* global importScripts, AureonAxrlen, ClassicGame */
'use strict';
self.window = self; // the vendored chess.js publishes itself on `window`
importScripts('vendor/chess.js', 'classic.js', 'aureon.axrlen.js', 'bots.js');

var runner = self.AurumBots.create();
self.onmessage = function (e) {
  var job = e.data;
  try { self.postMessage({ id: job.id, result: job.predict ? runner.predict(job) : runner.think(job) }); }
  catch (err) { self.postMessage({ id: job.id, error: String(err && err.message || err) }); }
};
