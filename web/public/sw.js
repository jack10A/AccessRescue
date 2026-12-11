// Offline shell for the crisis kiosk. Every page is a hash route, so the app is one HTML file plus
// hashed assets and the JSON exports. The worker keeps a copy of each, and serves the last good copy
// when the network is gone. It never caches the Ask-the-data API: an answer is not a saved document.
const VERSION = 'accessrescue-v2';
const CACHE = `${VERSION}-shell`;
const RUNTIME = `${VERSION}-runtime`;
const SCOPE = self.registration.scope;
const url = (path) => new URL(path, SCOPE).toString();

const DATA = [
  'clusters', 'county_december', 'county_month_2022', 'county_month_2023', 'findings',
  'meta', 'power_state', 'quality', 'survey', 'tables',
];
const CORE = [
  './', './index.html', './manifest.webmanifest', './favicon.svg', './icon-192.png', './icon-512.png',
  ...DATA.map((name) => `./data/${name}.json`),
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // addAll fails the whole install on one 404, so add what exists and keep going.
    await Promise.all(CORE.map((path) => cache.add(url(path)).catch(() => null)));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function staleWhileRevalidate(request, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  const network = fetch(request).then((response) => {
    if (response && response.ok) cache.put(request, response.clone());
    return response;
  }).catch(() => null);
  return hit || (await network) || Response.error();
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const target = new URL(request.url);
  if (target.origin !== self.location.origin) return;
  if (target.pathname.includes('/api/')) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const fresh = await fetch(request);
        const cache = await caches.open(CACHE);
        cache.put(url('./index.html'), fresh.clone());
        return fresh;
      } catch {
        const cache = await caches.open(CACHE);
        return (await cache.match(url('./index.html'))) || (await cache.match(url('./'))) || Response.error();
      }
    })());
    return;
  }

  if (target.pathname.includes('/data/') || target.pathname.endsWith('.webmanifest')) {
    event.respondWith(staleWhileRevalidate(request, CACHE));
    return;
  }

  event.respondWith(staleWhileRevalidate(request, RUNTIME));
});
