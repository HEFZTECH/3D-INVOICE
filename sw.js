/* Cache shell and essential CDN libraries for offline operation. */
const CACHE_NAME = 'hefz-retail-shell-v13';
const CORE_ASSETS = [
  './',
  './index.html',
  './keygen.html',
  './style.css',
  './app.js',
  './manifest.json',
  './app-icon-192.svg',
  './app-icon-512.svg'
];
const OPTIONAL_CDN_ASSETS = [
  'https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js',
  'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=Manrope:wght@400;500;600;700;800&display=swap'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(CORE_ASSETS.map(async (asset) => {
      try { await cache.add(asset); } catch (error) { /* A query-string warm-up URL may be unsupported by static hosting. */ }
    }));
    await Promise.all(OPTIONAL_CDN_ASSETS.map(async (url) => {
      try {
        const response = await fetch(url);
        if (response.ok) await cache.put(url, response);
      } catch (error) {
        // Optional resources may fail during installation while offline.
      }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('hefz-retail-shell-') && key !== CACHE_NAME).map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const isExternal = url.origin !== self.location.origin;
  if (isExternal && !['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'].includes(url.hostname)) return;

  event.respondWith((async () => {
    const cached = await caches.match(request, { ignoreSearch: false });
    if (cached) return cached;
    try {
      const response = await fetch(request);
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    } catch (error) {
      if (isExternal) return Response.error();
      if (request.mode === 'navigate') {
        const shell = await caches.match('./index.html');
        if (shell) return shell;
      }
      return new Response('Offline: this resource is not available in the cached app shell.', { status: 503, statusText: 'Offline' });
    }
  })());
});
