// Notices a new version once it is stored for offline use, and switches to it when the person asks.
const HOUR = 3_600_000
let registration: ServiceWorkerRegistration | undefined
let isReady = false
let listener: (() => void) | null = null
const ready = () => {
  isReady = true
  listener?.()
}

export function onUpdate(fn: () => void) {
  listener = fn
  if (isReady) fn()
  return () => void (listener = null)
}

/** Looks now. Resolves when a new version is stored and ready, or with false when there is none. Rejects when offline. */
export async function checkUpdate() {
  if (isReady) return true
  if (!registration) throw new Error("EOFFLINE: not stored for offline use")
  await registration.update()
  const worker = registration.installing
  if (worker)
    await new Promise<void>((done) => {
      const look = () => worker.state !== "installing" && done()
      worker.addEventListener("statechange", look)
      look()
    })
  return isReady || !!(registration.waiting && navigator.serviceWorker.controller)
}

/** Reloads into the new version. With unsaved edits the browser asks first, and staying keeps them. */
export function update() {
  const waiting = registration?.waiting
  if (!waiting) return location.reload() // another window already switched, or the reload was cancelled before
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true })
  waiting.postMessage("switch")
}

export async function keepUpdated() {
  const sw = navigator.serviceWorker
  if (!sw) return
  try {
    const reg = (registration = await sw.register("sw.js"))
    // Without a controller this is the first visit: what is on screen is already the newest.
    const watch = (worker: ServiceWorker | null) =>
      worker?.addEventListener("statechange", () => worker.state === "installed" && sw.controller && ready())
    if (reg.waiting && sw.controller) ready()
    watch(reg.installing)
    reg.addEventListener("updatefound", () => watch(reg.installing))
    if (sw.controller) sw.addEventListener("controllerchange", ready)
    // The browser only checks when the page loads, and an installed app can stay open for days.
    let checked = Date.now()
    addEventListener("focus", () => {
      if (Date.now() - checked < HOUR) return
      checked = Date.now()
      reg.update().catch(() => {}) // offline
    })
  } catch (e) {
    console.warn("Offline use is off:", (e as Error).message)
  }
}
