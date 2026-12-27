// Copies of unsaved edits in the browser's own storage on this computer, so that a crash doesn't lose them.
// Each window keeps its own; a window that starts takes over those of windows that are gone.
import type { Doc } from "@/store"

type Kept = { id: string; session: string; key: string; doc: Doc }
const session = crypto.randomUUID()
const lock = (id: string) => "mdd-window-" + id
navigator.locks?.request(lock(session), () => new Promise(() => {})) // held for as long as this window lives

function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T> | void) {
  return new Promise<T | undefined>((resolve, reject) => {
    const open = indexedDB.open("markdown-desk-drafts", 1)
    open.onupgradeneeded = () => open.result.createObjectStore("drafts", { keyPath: "id" })
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const t = open.result.transaction("drafts", mode, { durability: "strict" })
      const r = work(t.objectStore("drafts"))
      t.oncomplete = () => (open.result.close(), resolve(r?.result))
      t.onabort = () => (open.result.close(), reject(t.error))
    }
  })
}
const warn = (e: unknown) => console.warn("Unsaved edits can't be kept for recovery:", (e as Error)?.message)
const idOf = (key: string) => session + "\n" + key

const stored = new Map<string, string>()
let wanted = new Map<string, Doc>()
let timer: ReturnType<typeof setTimeout> | undefined
let queue: Promise<unknown> = Promise.resolve()

/** Writes what changed since the last time. */
export function flush() {
  clearTimeout(timer)
  timer = undefined
  const put = [...wanted].filter(([k, d]) => stored.get(k) !== d.draft)
  const gone = [...stored.keys()].filter((k) => !wanted.has(k))
  if (!put.length && !gone.length) return queue
  for (const [k, d] of put) stored.set(k, d.draft!)
  for (const k of gone) stored.delete(k)
  return (queue = queue.then(() => run("readwrite", (s) => {
    for (const [key, doc] of put) s.put({ id: idOf(key), session, key, doc } satisfies Kept)
    for (const k of gone) s.delete(idOf(k))
  })).catch(warn))
}
/** Called with every unsaved document after each change. Saved ones are dropped at once, edits at most twice a second. */
export function keep(dirty: Map<string, Doc>) {
  wanted = dirty
  if ([...stored.keys()].some((k) => !dirty.has(k))) flush()
  else timer ??= setTimeout(flush, 500)
}
export function discardAll() {
  wanted = new Map()
  return flush()
}

/** Edits left by windows that are gone. take returns the key a draft now has, or null to leave it for later. */
export async function recover(take: (key: string, doc: Doc) => string | null) {
  try {
    const all = (await run<Kept[]>("readonly", (s) => s.getAll())) ?? []
    const others = all.filter((k) => k.session !== session)
    if (!others.length) return { count: 0, waiting: false }
    const open = new Set((await navigator.locks?.query())?.held?.map((l) => l.name))
    const orphans = others.filter((k) => !open.has(lock(k.session)))
    let count = 0
    for (const { id, key, doc } of orphans) {
      const now = take(key, doc)
      if (now == null) continue
      count++
      await run("readwrite", (s) => {
        s.put({ id: idOf(now), session, key: now, doc } satisfies Kept)
        s.delete(id)
      })
      if (wanted.has(now)) stored.set(now, doc.draft!)
      else await run("readwrite", (s) => s.delete(idOf(now))) // discarded meanwhile
    }
    return { count, waiting: orphans.length < others.length }
  } catch (e) {
    warn(e)
    return { count: 0, waiting: false }
  }
}
