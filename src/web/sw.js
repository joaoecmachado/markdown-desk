// Keeps the whole app in the browser so it works offline. FILES and VERSION are filled in by vite.config.mts.
// A new version waits until every window is closed, so a running window never mixes two versions.
const PREFIX = "markdown-desk-"
const CACHE = PREFIX + VERSION
const scoped = new URL("./", self.location).href

self.addEventListener("install", (e) =>
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(scoped + f, { cache: "reload" })))))
)
// Other pages may share this site's address, so only caches with our prefix are removed.
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k)))))
)
self.addEventListener("fetch", (e) => {
  const { request } = e
  if (request.method !== "GET" || !request.url.startsWith(scoped)) return
  const key = request.mode === "navigate" ? scoped : request
  e.respondWith(caches.open(CACHE).then((c) => c.match(key, { ignoreSearch: true })).then((hit) => hit ?? fetch(request)))
})
