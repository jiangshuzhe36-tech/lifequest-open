const CACHE_NAME = 'lifequest-shell-v2';
const BASE = new URL('./', self.location.href);
const SHELL_FILES = [
  new URL('manifest.webmanifest', BASE).href,
  new URL('icon-192.png', BASE).href,
  new URL('icon-512.png', BASE).href,
];

async function precacheShell() {
  const cache = await caches.open(CACHE_NAME);
  const response = await fetch(BASE.href, { cache: 'reload' });
  if (!response.ok) throw new Error('Unable to fetch the app shell.');
  await cache.put(BASE.href, response.clone());
  const html = await response.text();
  const assetUrls = Array.from(html.matchAll(/<(?:script|link)[^>]+(?:src|href)=["']([^"']+)["']/gi))
    .map((match) => new URL(match[1], BASE))
    .filter((url) => url.origin === self.location.origin)
    .map((url) => url.href);
  await Promise.allSettled([...new Set([...SHELL_FILES, ...assetUrls])].map((url) => cache.add(url)));
}

self.addEventListener('install', (event) => {
  event.waitUntil(precacheShell());
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('lifequest-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(BASE.href, copy));
          return response;
        })
        .catch(() => caches.match(BASE.href)),
    );
    return;
  }

  event.respondWith(
    caches.match(request).then((cached) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(() => cached);
      return cached || network;
    }),
  );
});
