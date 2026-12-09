const CACHE_NAME = 'octave-v6';
const APP_ASSETS = [
    '/',
    '/index.html',
    '/css/style.css?v=6',
    '/js/identity.js?v=6',
    '/js/graph.js?v=6',
    '/js/algorithm.js?v=6',
    '/js/player.js?v=6',
    '/js/app.js?v=6',
    '/logo.png'
];

// Install: cache only the static app shell
self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => {
            return Promise.allSettled(APP_ASSETS.map(url => cache.add(url)));
        })
    );
});

// Activate: nuke ALL old caches (v1/v2/v3 all get deleted here)
self.addEventListener('activate', (event) => {
    event.waitUntil(
        Promise.all([
            self.clients.claim(),
            caches.keys().then((cacheNames) => {
                return Promise.all(
                    cacheNames.map((name) => {
                        if (name !== CACHE_NAME) {
                            console.log('[SW] Deleting old cache:', name);
                            return caches.delete(name);
                        }
                    })
                );
            })
        ])
    );
});

// FIXED FETCH STRATEGY:
// Only cache the known static app shell files.
// External requests (Invidious, YouTube, iTunes, Telegram, corsproxy, etc.) = always network-only.
// API-style paths = always network-only.
// This prevents unbounded cache growth and stale API responses.
self.addEventListener('fetch', (event) => {
    const url = event.request.url;

    // Only handle GET requests
    if (event.request.method !== 'GET') return;

    // External requests: never cache, pass straight through
    if (!url.startsWith(self.location.origin)) return;

    // Build a set of exact cacheable URLs from APP_ASSETS
    const origin = self.location.origin;
    const cacheableUrls = new Set(
        APP_ASSETS.map(asset => new URL(asset, origin).href)
    );

    // Check if this is a known static asset (strip query strings for matching)
    const urlWithoutQuery = url.split('?')[0];
    const isAppAsset = cacheableUrls.has(url) || cacheableUrls.has(urlWithoutQuery);

    // Network-first for app shell so UI/CSS updates appear immediately; cache fallback offline
    event.respondWith(
        fetch(event.request).then((networkResponse) => {
            if (isAppAsset && networkResponse && networkResponse.status === 200) {
                const clone = networkResponse.clone();
                caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
            }
            return networkResponse;
        }).catch(() => caches.match(event.request))
    );
});
