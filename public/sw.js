const CACHE_NAME = 'varta-shell-v4';
const FEED_CACHE = 'varta-feeds-v2';

const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './matcher.js',
  './manifest.json',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME && key !== FEED_CACHE)
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  const isFeedRequest =
    url.origin === self.location.origin &&
    (url.pathname.endsWith('/api/feeds') || url.pathname.endsWith('/data/feeds.json'));

  // Network-first for live RSS JSON proxy or static GitHub Pages feeds.json snapshot
  if (isFeedRequest) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok && (response.headers.get('content-type') || '').includes('json')) {
            const clone = response.clone();
            caches.open(FEED_CACHE).then((cache) => cache.put('varta-latest-feeds', clone));
          }
          return response;
        })
        .catch(() => caches.open(FEED_CACHE).then((c) => c.match('varta-latest-feeds')).then((cached) => cached || new Response(
          JSON.stringify({ error: 'Offline and no cached feeds yet', items: [], sources: [] }),
          { status: 503, headers: { 'Content-Type': 'application/json' } }
        )))
    );
    return;
  }

  // Skip other API routes
  if (url.origin === self.location.origin && url.pathname.includes('/api/')) {
    return;
  }

  // Navigation fallback to cached app shell
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res && res.ok) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Stale-while-revalidate for same-origin static assets and Google Fonts
  const isSameOrigin = url.origin === self.location.origin;
  const isFonts = url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com';
  if (!isSameOrigin && !isFonts) return;

  event.respondWith(
    caches.match(request).then((cached) => {
      const networkFetch = fetch(request)
        .then((res) => {
          if (res && (res.ok || res.type === 'opaque')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return res;
        })
        .catch(() => cached);
      return cached || networkFetch;
    })
  );
});
