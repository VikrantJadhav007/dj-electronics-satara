/* DJ Electronic's Satara – service worker (install as app + offline).
   - Page and content (data/…): network first, so Admin changes appear at once; saved copy when offline.
   - Images, styles, scripts, fonts: saved copy first (fast), refreshed in the background.
   - Admin portal, API calls, videos and maps are never cached. */
const VERSION = "dje-2026-12-12";
const CORE = [
  "./", "index.html", "manifest.webmanifest",
  "assets/css/style.css", "assets/js/i18n.js", "assets/js/main.js", "assets/js/welcome.js",
  "data/content.js", "data/content.json",
  "assets/img/logo.png", "assets/img/icon-192.png", "assets/img/dj-truck.jpg",
  "assets/img/pixel-gate.jpg", "assets/img/pixel-chakri.jpg", "assets/img/pixel-round.jpg", "assets/img/pixel-belt.jpg",
  "assets/img/pixel.jpg", "assets/img/thoran.jpg", "assets/img/dj-amplifier.jpg", "assets/img/whatsapp-qr.jpg"
];
const FONT_HOSTS = ["fonts.googleapis.com", "fonts.gstatic.com"];
const MAX_EXTRA = 120; // limit for photos uploaded later (uploads/…)

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(VERSION);
    // one failed file must not break the whole install
    await Promise.all(CORE.map((u) => cache.add(new Request(u, { cache: "reload" })).catch(() => {})));
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    for (const k of await caches.keys()) if (k !== VERSION) await caches.delete(k);
    await self.clients.claim();
  })());
});

const scopePath = () => new URL(self.registration.scope).pathname;

async function trim(cache) {
  const keys = await cache.keys();
  const extra = keys.filter((r) => new URL(r.url).pathname.startsWith(scopePath() + "uploads/"));
  for (const r of extra.slice(0, Math.max(0, extra.length - MAX_EXTRA))) await cache.delete(r);
}

async function networkFirst(req, fallbackUrl) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req);
    if (res.ok) await cache.put(fallbackUrl || req, res.clone());
    return res;
  } catch (e) {
    const hit = await cache.match(fallbackUrl || req, { ignoreSearch: true });
    if (hit) return hit;
    throw e;
  }
}

async function cacheFirst(req, event) {
  const cache = await caches.open(VERSION);
  const hit = await cache.match(req); // exact address – a new ?v= version is always fetched fresh
  const update = fetch(req).then(async (res) => {
    if (res.ok || res.type === "opaque") { await cache.put(req, res.clone()); trim(cache); }
    return res;
  });
  if (hit) { event.waitUntil(update.catch(() => {})); return hit; }
  try { return await update; }
  catch (e) {
    // offline and this exact version was never saved – use any saved version of the same file
    const any = await cache.match(req, { ignoreSearch: new URL(req.url).origin === location.origin });
    if (any) return any;
    throw e;
  }
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || req.headers.has("range")) return; // forms, admin saves, audio streaming → normal network
  const url = new URL(req.url);

  if (url.origin === location.origin) {
    const p = url.pathname.slice(scopePath().length - 1); // path inside the site, starting with "/"
    if (!url.pathname.startsWith(scopePath())) return;
    if (p.startsWith("/admin") || p.startsWith("/api/") || p === "/sw.js" || p.endsWith("admin-key.json")) return;
    if (req.mode === "navigate") { event.respondWith(networkFirst(req, new URL("index.html", self.registration.scope).href)); return; }
    if (p.startsWith("/data/")) { event.respondWith(networkFirst(req, new URL(p.slice(1), self.registration.scope).href)); return; }
    if (/\.(css|js|png|jpe?g|webp|svg|ico|webmanifest|mp3|m4a|ogg|wav)$/i.test(p)) { event.respondWith(cacheFirst(req, event)); return; }
    return;
  }
  if (FONT_HOSTS.includes(url.hostname)) event.respondWith(cacheFirst(req, event));
  // everything else (YouTube, Instagram, maps, GitHub API) → normal network, never stored
});
