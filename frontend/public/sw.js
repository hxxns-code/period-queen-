// Period Queen service worker.
// Caches ONLY the static app shell (HTML/JS/CSS/fonts/icons). It never caches /api responses or any personal data.
// Offline, the shell opens and the app shows its own "can't reach your space" state.
const VERSION = "__VERSION__";
const CACHE = "pq-shell-" + VERSION;
const PRECACHE = __PRECACHE__;

self.addEventListener("install", (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting())));
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith("pq-") && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));

self.addEventListener("fetch", (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin || url.pathname.startsWith("/api/")) return; // network only
  if (req.mode === "navigate") {
    // Stale-while-revalidate: open instantly from the cached shell, refresh it in the
    // background for next time. Falls back to the network on first install/offline shell miss.
    e.respondWith((async () => {
      const cached = await caches.match("/index.html");
      const network = fetch(req).then((res) => {
        if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put("/index.html", copy)); }
        return res;
      }).catch(() => cached || caches.match("/offline.html"));
      return cached || network;
    })());
    return;
  }
  if (/^\/(assets|icons)\//.test(url.pathname) || url.pathname === "/manifest.webmanifest") {
    e.respondWith(caches.match(req).then((hit) => hit || fetch(req).then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); return res; })));
  }
});

// ---- Web Push (server-delivered notifications) ----
// Every push must show a notification (userVisibleOnly; iOS enforces this). The payload is encrypted end to end and shown as sent:
// by default the server sends generic text so nothing private appears on a locked screen. Only the app's own origin is ever opened.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = {}; }
  const title = typeof data.title === "string" && data.title ? data.title.slice(0, 80) : "period queen";
  const options = {
    body: typeof data.body === "string" ? data.body.slice(0, 200) : "",
    tag: typeof data.tag === "string" ? data.tag.slice(0, 60) : "pq",
    icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", data: { url: "/" },
    vibrate: [150, 75, 150], silent: false, requireInteraction: false,
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if ("focus" in c) return c.focus();
    return self.clients.openWindow("/");
  }));
});
