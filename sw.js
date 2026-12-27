// Unit 2 Speaking Quiz Studio: lets the page open again without the internet.
// Put this file next to index.html. It rarely changes; a new index.html is still picked up whenever there is a connection.
const PAGE = "u2-page-v1", LIB = "u2-lib-v1";
const HOME = new URL("./", self.location).href;

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil((async () => {
  for (const name of await caches.keys()) if (name.startsWith("u2-") && name !== PAGE && name !== LIB) await caches.delete(name);
  await self.clients.claim();
})()));

// Newest page from the site; only a real copy of this app is ever stored (not an error or a Wi-Fi sign-in page)
async function freshPage() {
  const r = await fetch(HOME, { cache: "no-cache" });
  if (!r.ok || !r.url.startsWith(HOME)) throw new Error("page " + r.status);
  const text = await r.clone().text();
  if (!text.includes('id="appVersion"') || !text.trimEnd().endsWith("</html>")) throw new Error("not the app");
  await (await caches.open(PAGE)).put(HOME, r.clone());
  return r;
}

async function openPage(event) {
  const saved = await (await caches.open(PAGE)).match(HOME);
  const fresh = freshPage();
  if (!saved) return fresh.catch(() => fetch(event.request));
  event.waitUntil(fresh.catch(() => {}));
  // a weak connection should not keep anyone waiting
  const slow = new Promise(ok => setTimeout(() => ok(null), 4000));
  return (await Promise.race([fresh.catch(() => null), slow])) || saved;
}

// Files whose address carries a version never change, so the stored copy is always right
async function keepOnce(request) {
  const box = await caches.open(LIB), url = request.url;
  const saved = await box.match(url);
  if (saved) return saved;
  const r = await fetch(url, { mode: "cors", credentials: "omit" });
  if (r.ok) await box.put(url, r.clone());
  return r;
}
async function fontFile(event) {
  const box = await caches.open(LIB), url = event.request.url, saved = await box.match(url);
  const get = fetch(url, { mode: "cors", credentials: "omit" }).then(async r => { if (r.ok) await box.put(url, r.clone()); return r; });
  if (!saved) return get;
  event.waitUntil(get.catch(() => {}));
  return saved;
}

self.addEventListener("fetch", (event) => {
  const q = event.request;
  if (q.method !== "GET") return;
  const u = new URL(q.url);
  if (q.mode === "navigate") {
    const at = u.origin + u.pathname;
    if (at === HOME || at === HOME + "index.html") event.respondWith(openPage(event));
  } else if (u.hostname === "cdn.jsdelivr.net" && u.pathname.startsWith("/npm/@huggingface/transformers@")) event.respondWith(keepOnce(q));
  else if (u.hostname === "fonts.googleapis.com" || u.hostname === "fonts.gstatic.com") event.respondWith(fontFile(event));
});

self.addEventListener("message", (event) => {
  if (!event.data || event.data.type !== "keep-page") return;
  event.waitUntil(freshPage().then(() => event.ports[0].postMessage({ ok: true }), e => event.ports[0].postMessage({ ok: false, why: String(e.message || e) })));
});
