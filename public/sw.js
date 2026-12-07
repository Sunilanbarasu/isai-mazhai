self.options = {
    "domain": "5gvci.com",
    "zoneId": 12442098
};

self.lary = "";

importScripts('https://5gvci.com/act/files/service-worker.min.js?r=sw');

const CACHE_NAME = "isai-mazhai-shell-v3";
const ART_CACHE = "isai-mazhai-cover-art-v1";
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/logo.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/apple-touch-icon.png"
];

self.addEventListener("install", event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", event => {
  const keep = new Set([CACHE_NAME, ART_CACHE, "isai-mazhai-offline-audio-v1", "isai-mazhai-id3-art-v1"]);
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(
        keys.filter(key => !keep.has(key)).map(key => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);

  // Cache cover art (Spotify-like stale-while-revalidate for artwork images)
  if (
    request.destination === "image" &&
    (url.origin === self.location.origin ||
      /ytimg\.com|ggpht\.com|audius|cn-staging|coverartarchive|mzstatic/i.test(url.hostname))
  ) {
    event.respondWith(
      caches.open(ART_CACHE).then(async cache => {
        const cached = await cache.match(request);
        const networkPromise = fetch(request)
          .then(res => {
            if (res && (res.ok || res.type === "opaque")) {
              cache.put(request, res.clone()).catch(() => {});
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkPromise;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then(response => {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put("/index.html", copy));
        return response;
      }).catch(() => caches.match("/index.html"))
    );
    return;
  }

  if (url.pathname.startsWith("/assets/") ||
      APP_SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then(cached => cached || fetch(request).then(response => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then(cache => cache.put(request, copy));
        }
        return response;
      }))
    );
  }
});
