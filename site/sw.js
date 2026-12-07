// Offline cache: the lab works with no network after the first visit. It never sends data anywhere.
const C = "dropbydrop-v2";
const FILES = ["./", "index.html", "app.css", "app.js", "chem.mjs", "icon.svg", "manifest.webmanifest", "before.html", "before.js", "teacher.html", "teacher.js"];
self.addEventListener("install", (e) => e.waitUntil(caches.open(C).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) => e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== C).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(fetch(e.request).then((r) => { const cp = r.clone(); caches.open(C).then((c) => c.put(e.request, cp)); return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
