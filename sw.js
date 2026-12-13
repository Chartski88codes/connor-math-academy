const CACHE_NAME = 'connor-fc-v7-pause-ipad-scale';
const CORE_ASSETS = [
  './',
  './index.html',
  './play.html',
  './js/three.min.js',
  './js/three-addons.js',
  './js/arcade-game.js',
  './manifest.webmanifest',
  './assets/models/athlete.glb',
  './assets/connor-fc-crest.svg',
  './assets/alpine-trail-map.jpg',
  './assets/alpine-arcade-backdrop.jpg',
  './assets/alpine-clubhouse.jpg',
  './assets/apple-touch-icon.png',
  './assets/icon-192.png',
  './assets/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((response) => {
        if (response && response.status === 200) {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      })
      .catch(() => caches.match(event.request).then((cached) => cached || caches.match('./index.html')))
  );
});
