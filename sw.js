/* Офлайн-кэш: сначала сеть (чтобы обновления доходили сразу), без сети — кэш.
 * При изменении версии CACHE старый кэш удаляется. Запросы к /api/ (аккаунт) никогда не кэшируются.
 * Из наборов фигур заранее кэшируются классический, «Объёмные» (pseudo3d) и «Пластилин» (clay, WebP); выбранный набор попадает в кэш,
 * когда его загружают (ленивая загрузка), и потом работает без интернета.
 * Звуки: заранее кэшируется набор standard; выбранный другой набор кэшируется при загрузке. */
const CACHE = 'chess-kids-v8';
const PIECE_SET = 'cburnett';
const ASSETS = [
  './', './index.html', './style.css', './app.js', './puzzles.js', './chess.min.js', './themes.js', './progress-merge.js', './manifest.json',
  './icons/icon-192.png', './icons/icon-512.png', './icons/icon-maskable-512.png', './icons/apple-touch-icon.png'
].concat(['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'].map((c) => './pieces/' + PIECE_SET + '/' + c + '.svg'))
  .concat(['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'].map((c) => './pieces/pseudo3d/' + c + '.svg'))
  .concat(['wK', 'wQ', 'wR', 'wB', 'wN', 'wP', 'bK', 'bQ', 'bR', 'bB', 'bN', 'bP'].map((c) => './pieces/clay/' + c + '.webp'))
  .concat(['Move', 'Capture', 'Check', 'Error', 'Confirmation', 'Victory', 'Checkmate'].map((f) => './sound/standard/' + f + '.mp3'));
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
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
