// Network first, so prices and times are always fresh; the cached copy is the
// fallback when the phone has no signal. Staff pages and live data are never cached.
const CACHE = "tla-cf-v9";
const PHOTOS = "tla-photos-v1";
const SHELL = ["/", "/index.html", "/brand.css", "/shop.css", "/app.js", "/eye.js", "/app.html", "/app-install.js", "/logo-480.webp", "/logo-800.webp", "/mark.webp", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
       .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== PHOTOS).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const sameOrigin = url.origin === self.location.origin;
  const fonts = url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com";
  if (!sameOrigin && !fonts) return;
  // Shop photos keep their name forever, so the phone's own copy is always right: instant on the second visit.
  if (sameOrigin && url.pathname.startsWith("/file/products/")) {
    e.respondWith(caches.open(PHOTOS).then((c) => c.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) c.put(req, res.clone());
      return res;
    }))));
    return;
  }
  if (sameOrigin && /^\/(api|ops|staff|portal|reset|file)/.test(url.pathname)) return;

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok || res.type === "opaque") {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy));
        }
        return res;
      })
      .catch(() => caches.match(req).then((hit) => hit || (req.mode === "navigate" ? caches.match("/index.html") : undefined))),
  );
});
