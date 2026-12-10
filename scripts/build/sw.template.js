// Dead Signal's service worker (P19.4, ADR-0026). The build (scripts/build/service-worker.ts) writes
// it to sw.js with `MANIFEST` declared above this line: { version, cache, shell, assets }, paths relative
// to the worker's scope (the folder the game is served from).
//
// - The shell (index.html at the scope's root, every JS/CSS/wasm file, credits.json, the license
//   texts) is cached at install, per build (`cache`): the game starts with no network.
// - Everything under assets/ has a content-addressed URL, so it's cached the first time the game
//   fetches it and served from the cache after; activation drops what the build no longer names.
// - Once play has begun the page asks (`cache-all`) for the rest of the game's assets, fetched
//   three at a time at low priority, so places not yet visited work offline too.
// - A new version waits until the title's "Restart" asks it to take over (`skip-waiting`).
/* global MANIFEST */

const SHELL_CACHE = `ds-shell-${MANIFEST.cache}`;
const ASSET_CACHE = 'ds-assets';
const scope = self.registration.scope;
const toUrl = (path) => new URL(path, scope).href;
const INDEX = toUrl('./');
const SHELL = new Set(MANIFEST.shell.map(toUrl));
const ASSETS = new Set(MANIFEST.assets.map(toUrl));
const ASSET_ROOT = toUrl('assets/');

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL_CACHE).then((cache) => cache.addAll([...SHELL])));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('ds-shell-') && key !== SHELL_CACHE) await caches.delete(key);
      }
      const assets = await caches.open(ASSET_CACHE);
      for (const request of await assets.keys()) {
        if (!ASSETS.has(request.url)) await assets.delete(request);
      }
      await self.clients.claim();
    })(),
  );
});

/** Fetches every asset the cache lacks; one run at a time. Failures wait for the next run. */
let filling = null;
function cacheAll() {
  filling ??= (async () => {
    const cache = await caches.open(ASSET_CACHE);
    const have = new Set((await cache.keys()).map((request) => request.url));
    const missing = [...ASSETS].filter((url) => !have.has(url));
    const worker = async () => {
      for (let url = missing.pop(); url !== undefined; url = missing.pop()) {
        try {
          const response = await fetch(url, { priority: 'low' });
          if (response.status === 200) await cache.put(url, response);
        } catch {
          // Offline, or the file is gone: the next session's run tries again.
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  })().finally(() => {
    filling = null;
  });
  return filling;
}

self.addEventListener('message', (event) => {
  if (event.data?.type === 'skip-waiting') self.skipWaiting();
  else if (event.data?.type === 'cache-all') event.waitUntil(cacheAll());
});

// Every cached URL names one exact file, so a match ignores `Vary` (`vite preview` sends
// `Vary: Origin`, and module scripts carry an Origin that install's requests didn't).
const MATCH = { ignoreVary: true };

/** The cached copy, else the network's (kept for next time when it's a whole, same-origin 200). */
async function cacheFirst(event, cacheName) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(event.request, MATCH);
  if (hit) return hit;
  const response = await fetch(event.request);
  if (response.status === 200 && response.type === 'basic') {
    event.waitUntil(cache.put(event.request, response.clone()));
  }
  return response;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  const path = `${url.origin}${url.pathname}`;
  if (request.mode === 'navigate') {
    // The game is the one page at the scope's root (any query); other paths are the network's.
    if (path !== INDEX && path !== toUrl('index.html')) return;
    event.respondWith(
      caches
        .match(INDEX, { ...MATCH, cacheName: SHELL_CACHE })
        .then((hit) => hit ?? fetch(request)),
    );
    return;
  }
  const key = `${path}${url.search}`;
  if (SHELL.has(key)) event.respondWith(cacheFirst(event, SHELL_CACHE));
  else if (key.startsWith(ASSET_ROOT)) event.respondWith(cacheFirst(event, ASSET_CACHE));
});
