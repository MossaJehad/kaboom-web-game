const CACHE_NAME = "skyhop-arcade-v3";
const PRECACHE_URLS = [
  "/",
  "/manifest.webmanifest",
  "/assets/icons/favicon.png",
  "/assets/icons/icon-192.png",
  "/assets/ui/skyhop-logo.png",
  "/assets/ui/icon-coin.png",
  "/assets/birds/classic-sparrow.png",
  "/assets/scenes/sunny-meadow-sky.png",
  "/assets/scenes/sunny-meadow-far.png",
  "/assets/scenes/sunny-meadow-mid.png",
  "/assets/scenes/sunny-meadow-ground.png",
  "/assets/scenes/sunny-meadow-obstacle.png",
  "/assets/effects/particles/puff.png",
  "/assets/audio/flap.wav",
  "/assets/audio/score.wav",
  "/assets/audio/hit.wav",
  "/assets/audio/die.wav",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_URLS)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const url = new URL(event.request.url);
  // Ignore non-GET, cross-origin, and API calls (competitive scores & economy require live backend)
  if (
    event.request.method !== "GET" ||
    url.origin !== self.location.origin ||
    url.pathname.startsWith("/api/")
  ) {
    return;
  }

  // Network-first for HTML navigations so deployments never serve stale index.html with broken chunk hashes
  if (event.request.mode === "navigate") {
    event.respondWith(
      fetch(event.request)
        .then((response) => {
          if (response.ok) {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put("/", clone));
          }
          return response;
        })
        .catch(async () => {
          const cachedShell = await caches.match("/");
          return cachedShell || new Response("Offline", { status: 503, statusText: "Offline" });
        })
    );
    return;
  }

  // Cache-first with background refresh for static assets
  if (url.pathname.startsWith("/assets/") || url.pathname === "/manifest.webmanifest") {
    event.respondWith(
      caches.match(event.request).then((cached) => {
        const networkFetch = fetch(event.request)
          .then((response) => {
            if (response.ok) {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
            }
            return response;
          })
          .catch(() => cached || new Response("Offline", { status: 503, statusText: "Offline" }));
        return cached || networkFetch;
      })
    );
  }
});
