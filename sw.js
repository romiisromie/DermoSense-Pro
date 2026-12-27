// Network first, cache as a fallback: users always get the latest version when online.
const CACHE = 'dermosense-v2';
const FILES = ['./', 'index.html', 'icon.svg', 'manifest.webmanifest', 'src/styles.css', 'src/core.js', 'src/simulator.js', 'src/i18n.js', 'src/app.js',
  'device.html', 'src/device.css', 'src/patch.js', 'src/device.js', 'vendor/three.min.js', 'docs/patch.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('dermosense-') && k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  event.respondWith(fetch(request).then((response) => {
    if (response.ok) {
      const copy = response.clone();
      event.waitUntil(caches.open(CACHE).then((cache) => cache.put(request, copy)));
    }
    return response;
  }).catch(async () => (await caches.match(request)) || Response.error()));
});
