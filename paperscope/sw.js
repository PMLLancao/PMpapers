// Network-first for the app shell and the stable same-origin feed URLs.
const C = "paperscope-v9";
const SHELL = ["./", "index.html", "manifest.webmanifest", "icon.svg"];
const DATA = ["../data/briefing.json", "../data/meta.json"];
const dataUrls = new Set(DATA.map(path => new URL(path, self.registration.scope).href));
const allowed = new Set([...SHELL, ...DATA].map(path => new URL(path, self.registration.scope).href));

self.addEventListener("install", event => {
  event.waitUntil(caches.open(C).then(cache => cache.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith("paperscope-") && key !== C)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
async function networkFirst(request) {
  const cache = await caches.open(C);
  try {
    const response = await fetch(request);
    if (response.ok) {
      let valid = true;
      if (dataUrls.has(request.url)) {
        try {
          const data = await response.clone().json();
          valid = request.url.endsWith("/briefing.json")
            ? Boolean(data && data.generated_at_utc && Array.isArray(data.top10_weekly) && data.sections)
            : Boolean(data && data.last_updated_utc);
        } catch (_) { valid = false; }
      }
      if (valid) {
        try { await cache.put(request, response.clone()); } catch (_) { /* online still works */ }
        return response;
      }
      // A 200 HTML/error payload must not replace a previously valid JSON cache.
    }
    if (!response.ok && response.status < 500 && response.status !== 429) return response;
  } catch (_) { /* offline or temporary outage */ }
  const saved = await cache.match(request);
  if (!saved) return new Response("PaperScope is unavailable offline", {status: 503});
  const headers = new Headers(saved.headers);
  headers.set("X-PaperScope-Cache", "offline");
  return new Response(saved.body, {status: saved.status, statusText: saved.statusText, headers});
}
self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET" || !allowed.has(request.url)) return;
  event.respondWith(networkFirst(request));
});
