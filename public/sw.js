const CACHE_NAME = "econmind-os-shell-v4";
const APP_SHELL = [
  "./",
  "./manifest.webmanifest",
  "./brand/econmind-badge-192.png",
  "./brand/econmind-badge-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key)))).then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Private Beta responses always go to the server, even when offline.
  const betaPath = new URL("beta", self.registration.scope).pathname;
  if (url.pathname === betaPath || url.pathname.startsWith(betaPath + "/")) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request).then((response) => {
        const copy = response.clone();
        void caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        return response;
      }).catch(() => caches.match(request).then((cached) => cached || caches.match("./"))),
    );
    return;
  }

  // Keep the previous unversioned player cache intact for rollback.
  const isRuntime = url.href === new URL("world-player/country-runtime-entry.js", self.registration.scope).href;
  const integrity = "sha256-JAVmWQNilve9o122YuqZ297ObUOtQJTLdavA4QjJbPg=";
  const key = isRuntime ? url.href + "?runtime=" + encodeURIComponent(integrity) : request;
  const init = isRuntime ? { cache: "no-store", integrity } : undefined;
  event.respondWith(
    caches.match(key).then((cached) => cached || fetch(request, init).then((response) => {
      if (response.ok) {
        const copy = response.clone();
        void caches.open(CACHE_NAME).then((cache) => cache.put(key, copy));
      }
      return response;
    })),
  );
});
