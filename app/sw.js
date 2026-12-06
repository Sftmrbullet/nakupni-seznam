// Service worker: appka funguje i bez signálu v obchodě.
const VERSION = 'ns-v3';
const SHELL = ['./', './index.html', './styles.css', './app.js', './data.js', './vendor/supabase.js',
  './manifest.webmanifest', './icons/icon.svg', './icons/icon-192.png', '../data/recipes-seed.json'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL).catch(() => {})).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // Supabase řeší appka sama
  // network-first: vždy nejnovější verze, při výpadku z cache
  // no-cache = obejít HTTP cache prohlížeče (GitHub Pages ji drží 10 min) → nová verze appky hned
  const req = e.request.mode === 'navigate' ? e.request : new Request(e.request, { cache: 'no-cache' });
  e.respondWith(
    fetch(req).then((res) => {
      if (res.ok) { const copy = res.clone(); caches.open(VERSION).then((c) => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r || caches.match('./index.html')))
  );
});
