const CACHE_NAME = "isai-mazhai-shell-v6";
const ART_CACHE = "isai-mazhai-cover-art-v1";
const APP_SHELL = [
  "/",
  "/index.html",
  "/manifest.webmanifest",
  "/favicon.svg",
  "/logo.svg",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-touch-icon.png"
];

self.addEventListener("install", event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL).catch(() => {}))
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

  // Cache cover art (stale-while-revalidate for artwork images)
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
      fetch(request, { cache: "no-store" })
        .then(response => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put("/index.html", copy)).catch(() => {});
          }
          return response;
        })
        .catch(() => caches.match("/index.html"))
    );
    return;
  }

  if (url.pathname.startsWith("/assets/") || APP_SHELL.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then(cached => {
        if (cached) return cached;
        return fetch(request).then(response => {
          const ct = (response.headers && response.headers.get("content-type")) || "";
          // Guard against caching HTML SPA fallback as JS/CSS when hashes change
          if (url.pathname.startsWith("/assets/") && /text\/html/i.test(ct)) {
            return Response.error();
          }
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {});
          }
          return response;
        }).catch(() => cached || Response.error());
      })
    );
  }
});
