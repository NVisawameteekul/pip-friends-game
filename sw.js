// Offline support: the app shell and text are fetched fresh when online and served from cache when not;
// pictures are cached the first time they are seen. Audio is left to the browser.
const VERSION = 'zenji-v1';
const SHELL = ['./', 'index.html', 'css/app.css', 'favicon.svg', 'manifest.webmanifest', 'data/words.json', 'data/book/index.json',
  'js/main.js', 'js/i18n.js', 'js/store.js', 'js/ui.js', 'js/audio.js', 'js/quiz-gen.js', 'js/quiz-play.js', 'js/adventure.js', 'js/story.js', 'js/kart.js', 'js/parent.js'];

self.addEventListener('install', e => { e.waitUntil(caches.open(VERSION).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/audio/') || req.headers.has('range')) return;
  const put = res => { if (res.ok) { const copy = res.clone(); caches.open(VERSION).then(c => c.put(req, copy)); } return res; };
  if (/\.(webp|png|svg|jpg)$/.test(url.pathname)) e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(put)));
  else e.respondWith(fetch(req).then(put).catch(() => caches.match(req).then(hit => hit || caches.match('index.html'))));
});
