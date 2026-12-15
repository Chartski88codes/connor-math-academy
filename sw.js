const CACHE_NAME = 'connor-fc-v9-sprites-phaser4';
const CORE_ASSETS = [
  './',
  './index.html',
  './play.html',
  './js/phaser.min.js',
  './js/freistoss-rules.js',
  './js/freistoss-phaser.js',
  './manifest.webmanifest',
  './assets/connor-fc-crest.svg',
  './assets/alpine-trail-map.jpg',
  './assets/alpine-arcade-backdrop.jpg',
  './assets/alpine-clubhouse.jpg',
  './assets/sprites/striker.png',
  './assets/sprites/keeper-ready.png',
  './assets/sprites/keeper-dive.png',
  './assets/sprites/defender.png',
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
