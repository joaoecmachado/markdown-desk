// The browser's version of preload.js + main.js, built on the File System Access API (Edge and Chrome).
// Paths are made up: /Notes/sub/a.md is a.md inside the picked folder "Notes". Nothing outside a picked folder is reachable.
import { checkUpdate, onUpdate, update } from "./update"
import { t, type LanguageMode } from "@/lib/i18n"
import type { MdDesk, ThemeMode } from "@/mdDesk"

type Mode = { mode: "read" | "readwrite" }
type Asks = { queryPermission(m: Mode): Promise<PermissionState>; requestPermission(m: Mode): Promise<PermissionState> }
type Dir = FileSystemDirectoryHandle & Asks & { values(): AsyncIterable<Dir | File_> }
type File_ = FileSystemFileHandle & Asks
type Picker = Window & {
  showDirectoryPicker(o: { id?: string; mode: "readwrite"; startIn?: File_ }): Promise<Dir>
  showOpenFilePicker(o: object): Promise<File_[]>
  showSaveFilePicker(o: object): Promise<File_>
  launchQueue?: { setConsumer(fn: (p: { files?: readonly (Dir | File_)[] }) => void): void }
}
const w = window as unknown as Picker
const LANGUAGE = "mdd.language"
const OPEN = () => [{ description: t("Markdown, Word, PDF and text"), accept: {
  "text/markdown": [".md", ".markdown", ".mdx"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": [".docx"],
  "application/pdf": [".pdf"],
  "text/plain": [".txt"],
} }]
const MARKDOWN = [{ description: "Markdown", accept: { "text/markdown": [".md", ".markdown", ".mdx"] } }]

/** Single files opened without their folder are listed under this name. */
const LOOSE = "Opened files"
const roots = new Map<string, Dir>()
const loose = new Map<string, File_>()

/* ---------- Errors: the same codes Node gives, which lib/text explain() turns into words ---------- */
const CODES: Record<string, string> = {
  NotFoundError: "ENOENT",
  NotAllowedError: "EACCES",
  SecurityError: "EACCES",
  TypeMismatchError: "ENOTDIR",
  NoModificationAllowedError: "EBUSY",
  InvalidStateError: "EBUSY",
  QuotaExceededError: "ENOSPC",
}
const coded = <A extends unknown[], T>(fn: (...a: A) => Promise<T>) => async (...a: A) => {
  try {
    return await fn(...a)
  } catch (e) {
    const code = CODES[(e as Error).name]
    throw code ? new Error(`${code}: ${(e as Error).message}`) : e
  }
}
const missing = () => new Error("ENOENT: not found")

/* ---------- Paths to handles ---------- */
const split = (path: string) => path.split("/").filter(Boolean)
async function dirAt(parts: string[]): Promise<Dir> {
  let at = roots.get(parts[0])
  if (!at) throw missing()
  for (const p of parts.slice(1)) at = (await at.getDirectoryHandle(p)) as Dir
  return at
}
async function fileAt(path: string, create = false): Promise<File_> {
  const parts = split(path)
  const name = parts.pop()!
  if (parts[0] === LOOSE) {
    const h = loose.get(name)
    if (!h) throw missing()
    return h
  }
  return (await (await dirAt(parts)).getFileHandle(name, { create })) as File_
}
async function find(path: string): Promise<Dir | File_ | "loose"> {
  const parts = split(path)
  if (parts.length === 1) return parts[0] === LOOSE ? "loose" : dirAt(parts)
  try {
    return await fileAt(path)
  } catch (e) {
    if ((e as Error).name === "TypeMismatchError") return dirAt(parts)
    throw e
  }
}
async function write(path: string, data: string | Blob, create: boolean) {
  const file = await fileAt(path, create)
  // Dropped files and files opened from the desktop start out read-only; the browser asks at the first save.
  if ((await file.queryPermission({ mode: "readwrite" })) !== "granted" && (await file.requestPermission({ mode: "readwrite" })) !== "granted")
    throw new Error("EACCES: the browser was not allowed to change the file")
  const out = await file.createWritable()
  try {
    await out.write(data)
  } catch (e) {
    await out.abort().catch(() => {})
    throw e
  }
  await out.close() // the file on disk is replaced only here
}

/** The name a handle is listed under. It keeps that name in later visits, because saved paths start with it; another one with that name gets a number. */
async function register<H extends Dir | File_>(map: Map<string, H>, handle: H) {
  for (const [name, h] of map) if (await h.isSameEntry(handle)) return map.set(name, handle) && name
  const isRoot = (map as unknown) === roots
  const before: Known[] = isRoot ? await folders() : await files()
  for (const k of before) if (await k.handle.isSameEntry(handle)) return map.set(k.name, handle) && k.name
  const recent = Object.values(JSON.parse(localStorage.getItem("mdd.recent") ?? "{}") as Record<string, string[]>).flat()
  const taken = (n: string) => {
    const path = isRoot ? `/${n}` : `/${LOOSE}/${n}`
    return map.has(n) || n === LOOSE || before.some((k) => k.name === n) || recent.some((p) => p === path || p.startsWith(path + "/"))
  }
  const [, stem, ext] = /^(.+?)(\.[^.]+)?$/.exec(handle.name) ?? ["", handle.name || "Folder", ""]
  let name = stem + (ext ?? "")
  for (let n = 2; taken(name); n++) name = `${stem} (${n})${ext ?? ""}`
  map.set(name, handle)
  return name
}
async function adopt(handle: Dir | File_): Promise<string> {
  if (handle.kind === "directory") return "/" + (await register(roots, handle as Dir))
  const path = await inRoots(handle)
  if (path) return path
  const known = await knownFolder(handle)
  if (known && (await known.queryPermission({ mode: "readwrite" })) === "granted") {
    await register(roots, known)
    return (await inRoots(handle))!
  }
  const name = await register(loose, handle as File_)
  const others = (await files()).filter((k) => k.name !== name)
  await db("readwrite", (s) => s.put([{ name, handle }, ...others].slice(0, KEPT), "files")).catch(() => {})
  return `/${LOOSE}/${name}`
}
async function inRoots(handle: Dir | File_) {
  for (const [name, root] of roots) {
    const inside = await root.resolve(handle)
    if (inside) return ["", name, ...inside].join("/")
  }
  return null
}
const picked = async (ask: () => Promise<Dir | File_>) => {
  try {
    return await adopt(await ask())
  } catch (e) {
    if ((e as Error).name === "AbortError") return null
    throw e
  }
}

/* ---------- The last folder, kept in IndexedDB because localStorage can't hold a handle ---------- */
/** Saved when a folder is shown, not when it is picked: going back to an earlier folder counts too. */
let remembered = ""
type Last = { name: string; handle: Dir }
type Known = { name: string; handle: Dir | File_ }
const KEPT = 20
function db<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open("markdown-desk", 1)
    open.onupgradeneeded = () => open.result.createObjectStore("kv")
    open.onerror = () => reject(open.error)
    open.onsuccess = () => {
      const t = open.result.transaction("kv", mode)
      const r = run(t.objectStore("kv"))
      t.oncomplete = () => (open.result.close(), resolve(r.result))
      t.onabort = () => (open.result.close(), reject(t.error))
    }
  })
}
async function remember(last: Last) {
  await db("readwrite", (s) => s.put(last, "folder"))
  const others = (await folders()).filter((k) => k.name !== last.name)
  await db("readwrite", (s) => s.put([last, ...others].slice(0, KEPT), "folders"))
}
/** Folders shown before, newest first: a file opened on its own is shown in one of these if it is there. */
async function folders(): Promise<Last[]> {
  const stored = await db<(Last | Dir)[] | undefined>("readonly", (s) => s.get("folders")).catch(() => undefined)
  if (!stored) return []
  const out: Last[] = stored.filter((k): k is Last => "handle" in k)
  if (out.length === stored.length) return out
  // Up to version 2.1 only the handles were kept, without the names they were listed under.
  const last = await recall()
  if (last && !out.some((k) => k.name === last.name)) out.push(last)
  for (const h of stored) {
    if ("handle" in h || (last && (await h.isSameEntry(last.handle)))) continue
    let name = h.name
    for (let n = 2; out.some((k) => k.name === name); n++) name = `${h.name} (${n})`
    out.push({ name, handle: h })
  }
  return out
}
/** Files opened on their own before. */
const files = () => db<{ name: string; handle: File_ }[] | undefined>("readonly", (s) => s.get("files")).then((f) => f ?? [], () => [])
async function knownFolder(file: Dir | File_) {
  for (const { handle } of await folders()) if (await handle.resolve(file).catch(() => null)) return handle
  return null
}
const recall = () => db<Last | undefined>("readonly", (s) => s.get("folder")).catch(() => undefined)

/* ---------- Theme: the CSS follows prefers-color-scheme, so a fixed theme switches those rules on or off ---------- */
const THEME = "mdd.theme"
const media: { rule: CSSMediaRule; was: string }[] = []
function collect(rules: CSSRuleList) {
  for (const r of rules) {
    if (r instanceof CSSMediaRule && r.media.mediaText.includes("prefers-color-scheme")) media.push({ rule: r, was: r.media.mediaText })
    if ("cssRules" in r) collect(r.cssRules as CSSRuleList)
  }
}
function applyTheme(mode: ThemeMode) {
  if (!media.length) for (const s of document.styleSheets) collect(s.cssRules)
  for (const { rule, was } of media)
    rule.media.mediaText = mode === "system" ? was : was.includes("dark") === (mode === "dark") ? "all" : "not all"
  document.documentElement.style.colorScheme = mode === "system" ? "" : mode
  colorTitleBar()
}
/** The installed app's title bar, or the strip behind its window buttons, takes the page's background. */
const themeColor = Object.assign(document.createElement("meta"), { name: "theme-color" })
document.head.append(themeColor)
const systemDark = matchMedia("(prefers-color-scheme: dark)")
function colorTitleBar() {
  const saved = savedTheme()
  themeColor.content = (saved === "system" ? systemDark.matches : saved === "dark") ? "#0a0a0a" : "#ffffff"
}
systemDark.addEventListener("change", colorTitleBar)
const savedTheme = (): ThemeMode => {
  const t = localStorage.getItem(THEME)
  return t === "light" || t === "dark" ? t : "system"
}

/* ---------- Keys: the page has no native menu ---------- */
function action(e: KeyboardEvent): string | null {
  if (e.getModifierState("AltGraph")) return null
  const mod = mac ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey
  if (e.altKey && !mod && !e.shiftKey && !e.ctrlKey && !e.metaKey) return { KeyZ: "toggle-wrap", KeyN: "new-file" }[e.code] ?? null
  if (!mod) return null
  if (e.altKey) return e.shiftKey ? null : e.code === "KeyS" ? "save-all" : mac && e.code === "KeyF" ? "replace" : null
  const key = e.key.toLowerCase()
  if (e.shiftKey) return key === "o" ? "open-file" : null
  const digit = { Digit1: "toggle-files", Digit2: "toggle-source", Digit3: "toggle-preview" }[e.code]
  return digit ?? { n: "new-file", o: "open-folder", p: "quick-open", s: "save", f: "find", g: "headings", ...(mac ? {} : { h: "replace" }) }[key] ?? null
}
const mac = /mac/i.test(navigator.platform)

/* ---------- Files opened from the desktop, once the app is installed ---------- */
let openPath: ((path: string) => void) | null = null
const early: string[] = []
w.launchQueue?.setConsumer(async ({ files }) => {
  if (!files?.length) return
  const path = await adopt(files[0])
  if (openPath) openPath(path)
  else early.push(path)
})

let dirty = 0
addEventListener("beforeunload", (e) => {
  if (dirty) e.preventDefault() // the browser shows its own "Leave site?" question
})

const bridge: MdDesk = {
  platform: "web",
  fs: {
    readdir: coded(async (path) => {
      const entry = (name: string, isDirectory: boolean) => ({ name, isDirectory, isFile: !isDirectory, isSymbolicLink: false })
      const parts = split(path)
      if (parts[0] === LOOSE && !loose.size) throw missing() // after a restart
      if (parts[0] === LOOSE) return [...loose.keys()].map((n) => entry(n, false))
      const out = []
      for await (const h of (await dirAt(parts)).values()) out.push(entry(h.name, h.kind === "directory"))
      if (parts[0] !== remembered) {
        remembered = parts[0]
        await remember({ name: parts[0], handle: roots.get(parts[0])! }).catch(() => {})
      }
      return out
    }),
    stat: coded(async (path) => {
      const h = await find(path)
      if (h === "loose" || h.kind === "directory") return { isDirectory: true, isFile: false, size: 0, mtimeMs: 0 }
      const f = await (h as File_).getFile()
      return { isDirectory: false, isFile: true, size: f.size, mtimeMs: f.lastModified }
    }),
    readFile: coded(async (path, encoding) => {
      const file = await (await fileAt(path)).getFile()
      if (encoding === "base64") {
        const url = await new Promise<string>((resolve, reject) => {
          const r = new FileReader()
          r.onload = () => resolve(r.result as string)
          r.onerror = () => reject(r.error)
          r.readAsDataURL(file)
        })
        return url.slice(url.indexOf(",") + 1)
      }
      const data = await file.arrayBuffer()
      // Decoding anything else as UTF-8 would replace bytes, and saving would then damage the file.
      try {
        return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(data)
      } catch {
        throw new Error("EENCODING: not UTF-8")
      }
    }),
    // create: a file deleted meanwhile is brought back, as on the desktop.
    writeFile: coded((path, data) => write(path, data, true)),
    createFile: coded(async (path, data) => {
      if (split(path)[0] === LOOSE) throw new Error(t("open a folder first, new files need one"))
      if (await bridge.fs.exists(path)) throw new Error("EEXIST: the file exists")
      await write(path, data, true)
    }),
    createImage: coded(async (path, base64) => {
      if (await bridge.fs.exists(path)) throw new Error("EEXIST: the file exists")
      await write(path, new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]), true)
    }),
    exists: coded((path) => find(path).then(() => true, (e) => {
      if (e.name === "NotFoundError" || String(e.message).startsWith("ENOENT")) return false
      throw e
    })),
    realpath: coded(async (path) => (await find(path)) && path),
  },
  homedir: async () => "/",
  pickFolder: () => picked(() => w.showDirectoryPicker({ id: "folder", mode: "readwrite" })),
  pickFile: () =>
    picked(async () => (await w.showOpenFilePicker({
      id: "file",
      types: OPEN(),
    }))[0]),
  pickNewFile: (name) =>
    picked(() => w.showSaveFilePicker({ id: "file", suggestedName: name, types: MARKDOWN, excludeAcceptAllOption: true }).catch((e) => {
      // Save all with several new files: the browser opens one dialog per key press or click.
      throw e.name === "SecurityError" ? new Error(t("the browser asks for one new file at a time, so save it again")) : e
    })),
  reveal: async () => {},
  initialPath: async () => null,
  getTheme: async () => savedTheme(),
  setTheme: async (mode) => {
    localStorage.setItem(THEME, mode)
    applyTheme(mode)
  },
  getLanguage: async () => ({ mode: (localStorage.getItem(LANGUAGE) as LanguageMode | null) ?? "system", system: [...navigator.languages] }),
  setLanguage: async (mode) => localStorage.setItem(LANGUAGE, mode),
  setDirty: async (n) => void (dirty = n),
  closeNow: async () => {},
  onMenu(fn) {
    const down = (e: KeyboardEvent) => {
      const a = action(e)
      if (!a) return
      e.preventDefault()
      e.stopPropagation()
      if (!e.repeat) fn(a)
    }
    addEventListener("keydown", down, true)
    return () => removeEventListener("keydown", down, true)
  },
  onOpenPath(fn) {
    openPath = fn
    early.splice(0).forEach(fn)
    return () => void (openPath = null)
  },
  pathForFile: () => "",
  web: {
    onUpdate,
    checkUpdate,
    update,
    async pathForDrop(item) {
      const h = await (item as DataTransferItem & { getAsFileSystemHandle(): Promise<Dir | File_ | null> }).getAsFileSystemHandle()
      return h && adopt(h)
    },
    loose: "/" + LOOSE,
    async folderOf(path) {
      const file = await fileAt(path)
      const known = await knownFolder(file)
      let dir = known
      if (known) {
        if ((await known.requestPermission({ mode: "readwrite" })) !== "granted") return null
      } else {
        try {
          dir = await w.showDirectoryPicker({ mode: "readwrite", startIn: file })
        } catch (e) {
          if ((e as Error).name === "AbortError") return null
          throw e
        }
        if (!(await dir.resolve(file))) throw new Error(t('it isn\'t in "{folder}", so pick the folder that holds it', { folder: dir.name }))
      }
      await register(roots, dir!)
      return inRoots(file)
    },
    async settle(path) {
      const name = split(path)[1]
      const file = loose.get(name)
      const now = file && (await inRoots(file))
      if (now) loose.delete(name)
      return now || null
    },
    async allow(path) {
      const [name, file] = split(path)
      const single = name === LOOSE
      if (single ? loose.has(file) : roots.has(name)) return path
      const known = (single ? await files() : await folders()).find((k) => k.name === (single ? file : name))
      if (!known) throw missing()
      if ((await known.handle.requestPermission({ mode: "readwrite" })) !== "granted") return null
      if (single) return adopt(known.handle)
      roots.set(name, known.handle as Dir)
      return path
    },
    async lastFolder() {
      const last = await recall()
      if (!last) return null
      const granted = (await last.handle.queryPermission({ mode: "readwrite" })) === "granted"
      if (granted) roots.set(last.name, last.handle)
      return { path: "/" + last.name, name: last.name, granted }
    },
    async forgetLastFolder() {
      remembered = ""
      await db("readwrite", (s) => s.delete("folder")).catch(() => {})
    },
    async allowLastFolder() {
      const last = await recall()
      if (!last || (await last.handle.requestPermission({ mode: "readwrite" })) !== "granted") return false
      roots.set(last.name, last.handle)
      return true
    },
  },
}
window.mdDesk = bridge
export const ready = () => applyTheme(savedTheme())
