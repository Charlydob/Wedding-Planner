const version = 'wedding-offline-v1';
self.addEventListener('install', event => event.waitUntil(caches.open(version).then(cache => cache.addAll(['/offline.html','/style.css']))));
self.addEventListener('activate', event => event.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('wedding-offline-') && key !== version).map(key => caches.delete(key))))));
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin || event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate' && url.pathname === '/') event.respondWith(fetch(event.request).catch(() => caches.match('/offline.html')));
  if (url.pathname === '/style.css') event.respondWith(fetch(event.request).catch(() => caches.match('/style.css')));
});