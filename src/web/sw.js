// Keeps the whole app in the browser so it works offline. FILES and VERSION are filled in by vite.config.mts.
// A new version waits until the person clicks "Update ready" or every window is closed. The version before it is kept,
// because other windows may still be running it and load parts of it later.
const PREFIX = "markdown-desk-"
const CACHE = PREFIX + VERSION
const scoped = new URL("./", self.location).href

self.addEventListener("install", (e) => e.waitUntil(store()))
async function store() {
  const cache = await caches.open(CACHE)
  try {
    await cache.addAll(FILES.map((f) => new Request(scoped + f, { cache: "reload" })))
    // Just after publishing, the site can serve a page from another version, which would open blank from here.
    // File names in assets/ change with their content, so the page belongs to this version if it names only our files.
    const named = (await (await cache.match(scoped)).text()).match(/assets\/[^"]+/g)
    if (!named?.every((f) => FILES.includes(f))) throw new Error("the page is from another version")
  } catch (e) {
    await caches.delete(CACHE) // the version in use stays, and the browser tries again at its next check
    throw e
  }
}
self.addEventListener("message", (e) => e.data === "switch" && self.skipWaiting())
// Other pages may share this site's address, so only caches with our prefix are removed.
self.addEventListener("activate", (e) =>
  e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith(PREFIX) && k !== CACHE).slice(0, -1).map((k) => caches.delete(k)))))
)
self.addEventListener("fetch", (e) => {
  const { request } = e
  if (request.method !== "GET" || !request.url.startsWith(scoped)) return
  const key = request.mode === "navigate" ? scoped : request
  e.respondWith(caches.open(CACHE).then((c) => c.match(key, { ignoreSearch: true })).then((hit) => hit ?? caches.match(request)).then((hit) => hit ?? fetch(request)))
})
