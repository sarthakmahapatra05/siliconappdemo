// SiliconInduction — developer dashboard service worker
// Network-first with cache fallback: always tries to fetch the latest version
// first (this is a dashboard with live-ish data), and only serves the last
// cached copy of the shell when the network request fails — i.e. genuinely
// offline, not just slow.

const CACHE_NAME = 'developer-dashboard-shell-v1';
const SHELL_ASSETS = [
  './developer-dashboard.html',
  './developer-manifest.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request)
      .then((response) => {
        const responseCopy = response.clone();
        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseCopy));
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
