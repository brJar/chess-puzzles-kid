/* Офлайн-кэш: сначала кэш, потом сеть. При обновлении версии старый кэш удаляется. */
const CACHE = 'chess-kids-v2';
const ASSETS = [
  './', './index.html', './style.css', './app.js', './puzzles.js', './chess.min.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png',
  './pieces/wK.svg', './pieces/wQ.svg', './pieces/wR.svg', './pieces/wB.svg', './pieces/wN.svg', './pieces/wP.svg',
  './pieces/bK.svg', './pieces/bQ.svg', './pieces/bR.svg', './pieces/bB.svg', './pieces/bN.svg', './pieces/bP.svg'
];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  // Сначала сеть (чтобы обновления доходили сразу), при отсутствии сети — кэш.
  e.respondWith(
    fetch(req).then((res) => {
      if (res && res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      if (req.mode === 'navigate') return caches.match('./index.html');
      return new Response('', { status: 504 });
    }))
  );
});
