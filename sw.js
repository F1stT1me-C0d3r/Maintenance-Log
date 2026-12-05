const CACHE = 'v2';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c =>
    c.addAll(['/', '/index.html', '/log.html', '/entries.html', '/vehicle.html', '/rules.html', '/vehicles.html',
              '/style.css', '/script.js', '/entries.js', '/js/common.js', '/js/fleet.js', '/js/vehicle.js', '/js/rules.js', '/js/vehicles.js'])
  ));
  self.skipWaiting();
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))));
});
self.addEventListener('fetch', e => {
  if (e.request.url.includes('/api/')) return; // never cache data
  e.respondWith(fetch(e.request).catch(() => caches.match(e.request)));
});
