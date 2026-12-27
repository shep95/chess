/* Aurum Chess — offline cache. Bump VERSION when files change. */
const VERSION = 'aurum-v10';
const FILES = [
  './', './index.html', './arena.html', './css/arena.css', './js/aureon.axrlen.js', './js/bots.js', './js/arena.js', './js/uci.js', './js/flags.js', './icons/flags/sharma.png', './icons/flags/no.svg', './icons/flags/it.svg', './icons/flags/fi.svg', './js/vendor/stockfish/stockfish-19-lite-single.js', './js/vendor/stockfish/stockfish-19-lite-single.wasm', './js/axrlen-worker.js', './css/style.css', './manifest.webmanifest',
  './js/vendor/chess.js', './js/four.js', './js/insight.js', './js/classic.js', './js/duck.js', './js/tourney.js', './js/bughouse.js', './js/pieces.js', './js/motion.js', './fonts/cormorant.woff2', './fonts/cormorant-italic.woff2', './fonts/manrope.woff2',
  './js/sound.js', './js/store.js', './js/board.js', './js/app.js',
  './icons/icon.svg', './icons/icon-192.png', './icons/icon-512.png'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request, { ignoreSearch: true }).then((hit) => hit || fetch(e.request).then((res) => {
      if (res.ok && new URL(e.request.url).origin === location.origin) {
        const copy = res.clone();
        caches.open(VERSION).then((c) => c.put(e.request, copy));
      }
      return res;
    }).catch(() => caches.match('./index.html')))
  );
});
