/*
 * Flags shown beside bot names. sharma aureon elion carries its owner's mark;
 * Stockfish carries the countries of its founding authors. The Aurum bots have
 * none until their author's country is known.
 */
(function (root) {
  'use strict';
  var SETS = [
    { match: /^sharma aureon elion/, flags: [['sharma.png', 'sharma']] },
    { match: /^Stockfish/, flags: [['no.svg', 'Norway (Tord Romstad)'], ['it.svg', 'Italy (Marco Costalba)'], ['fi.svg', 'Finland (Joona Kiiski)']] }
  ];
  function of(name) {
    for (var i = 0; i < SETS.length; i++) if (SETS[i].match.test(String(name))) return SETS[i].flags;
    return [];
  }
  function img(f) {
    var n = document.createElement('img');
    n.src = 'icons/flags/' + f[0]; n.alt = f[1]; n.title = f[1]; n.className = 'flag';
    return n;
  }
  // Puts the flags for `name` in front of whatever `el` already shows.
  function prepend(el, name) {
    of(name).slice().reverse().forEach(function (f) { el.insertBefore(img(f), el.firstChild); });
    return el;
  }
  function html(name) {
    return of(name).map(function (f) { return img(f).outerHTML; }).join('');
  }
  var api = { of: of, prepend: prepend, html: html };
  root.Flags = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
