// App state and every file operation, ported from v1. Components read it with useDesk and call the functions below.
import { toast } from "sonner"
import { create } from "zustand"
import { editor } from "@/editor"
import * as drafts from "@/lib/drafts"
import { convert, IMPORT, linkTo } from "@/lib/convert"
import { pickLanguage, plural, setWords, t, type Language, type LanguageMode } from "@/lib/i18n"
import { links } from "@/lib/links"
import { makePaths } from "@/lib/paths"
import { badFileName, byName, explain, MD, norm, toDisk, usesCrlf } from "@/lib/text"
import type { ThemeMode, UpdateMode } from "@/mdDesk"
import { print, savePdf } from "@/print"
import { checkForUpdates, keepLooking } from "@/updates"

export const desk = window.mdDesk
const web = desk.web
const os = web ? navigator.platform : desk.platform
export const mac = /^(darwin|mac)/i.test(os)
export const paths = makePaths(desk.platform, /^win/i.test(os))
export const mod = mac ? "⌘" : "Ctrl+"
/** Browsers keep Ctrl+N for themselves in a normal tab. */
export const newFileKeys = web ? (mac ? "⌥N" : "Alt+N") : mod + "N"

/**
 * text is what is on disk (with \n); draft is what the editor holds when it differs.
 * A converted file also has its pictures (name to base64), which are saved with it, and the folder it came from.
 */
export type Doc = { path: string; text: string; draft: string | null; crlf: boolean; mtime: number; untitled?: boolean; images?: Record<string, string>; folder?: string }
export type Column = "files" | "source" | "preview"
export const COLUMNS: Column[] = ["files", "source", "preview"]
export const DEFAULT_LAYOUT = { filesW: 250, srcF: 0.5 }

const saved = {
  get<T>(k: string, d: T): T {
    try {
      const v = localStorage.getItem("mdd." + k)
      return v == null ? d : (JSON.parse(v) as T)
    } catch {
      return d
    }
  },
  set(k: string, v: unknown) {
    try {
      localStorage.setItem("mdd." + k, JSON.stringify(v))
    } catch {}
  },
}

type Recent = { dirs: string[]; files: string[] }
const RECENT = 5
const savedRecent = (): Recent => ({ dirs: [], files: [], ...saved.get<Partial<Recent>>("recent", {}) })

type State = {
  ready: boolean
  /** Web: the last folder, when the browser wants a click before giving it back. */
  reopen: string | null
  /** Web: a new version is waiting. */
  updateReady: boolean
  /** Shown on the home screen, newest first. */
  recent: Recent
  dir: string
  listing: { dirs: string[]; files: string[] }
  cur: string | null
  docs: Record<string, Doc>
  /** Null in the web version, which always updates itself. */
  updates: UpdateMode | null
  wrap: boolean
  theme: ThemeMode
  language: LanguageMode
  layout: { filesW: number; srcF: number; hidden: Column[] }
  dialog: "new-file" | "quick-open" | "headings" | null
  anchor: string | null
}
const layout = { ...DEFAULT_LAYOUT, hidden: [], ...saved.get<Partial<State["layout"]>>("layout", {}) }
layout.hidden = layout.hidden.filter((c) => COLUMNS.includes(c)).slice(0, 2)

export const useDesk = create<State>(() => ({
  ready: false,
  reopen: null,
  updateReady: false,
  updates: null,
  recent: savedRecent(),
  dir: "",
  listing: { dirs: [], files: [] },
  cur: null,
  docs: {},
  wrap: saved.get("wrap", true),
  theme: "system",
  language: "system",
  layout,
  dialog: null,
  anchor: null,
}))
const get = useDesk.getState
const set = useDesk.setState

export const docOf = (s: State, path = s.cur) => (path == null ? undefined : s.docs[paths.key(path)])
export const isDirty = (d?: Doc) => d?.draft != null
/** New files without a place on disk yet. An empty one is listed only while it is open. */
export const untitledDocs = (s: State) => Object.values(s.docs).filter((d) => d.untitled && (isDirty(d) || paths.same(d.path, s.cur)))
export const dirtyDocs = (s: State) => Object.values(s.docs).filter(isDirty)
const patchDoc = (path: string, patch: Partial<Doc>) => {
  const k = paths.key(path)
  set((s) => (s.docs[k] ? { docs: { ...s.docs, [k]: { ...s.docs[k], ...patch } } } : s))
}
/** The web version's made-up folder for files opened on their own has a name in English. */
export const shownPath = (path: string) => (web && (path + "/").startsWith(web.loose + "/") ? "/" + t("Opened files") + path.slice(web.loose.length) : path)
const fail = (message: string) => toast.error(message)

/* ---------- Recently opened ---------- */
/** Reads the saved list first: another window may have changed it. */
function editRecent(change: (r: Recent) => Recent) {
  const recent = change(savedRecent())
  set({ recent })
  saved.set("recent", recent)
}
const without = (list: string[], path: string) => list.filter((p) => !paths.same(p, path))
const addRecent = (kind: keyof Recent, path: string) =>
  editRecent((r) => ({ ...r, [kind]: [path, ...without(r[kind], path)].slice(0, RECENT) }))
export const forgetRecent = (path: string) => editRecent((r) => ({ dirs: without(r.dirs, path), files: without(r.files, path) }))
export const clearRecent = () => editRecent(() => ({ dirs: [], files: [] }))
export async function openRecent(path: string) {
  try {
    const now = web ? await web.allow(path) : path
    if (!now) return false
    if (now !== path) forgetRecent(path)
    return await openPath(now)
  } catch (e) {
    fail(t("Can't open {name}: {why}.", { name: paths.base(path), why: explain(e) }))
    if (gone(e)) forgetRecent(path)
    return false
  }
}
const gone = (e: unknown) => String((e as Error).message).startsWith("ENOENT")

/* ---------- Folders ---------- */
async function list(dir: string) {
  const dirs: string[] = []
  const files: string[] = []
  await Promise.all(
    (await desk.fs.readdir(dir)).map(async (e) => {
      let { isDirectory, isFile } = e
      if (e.isSymbolicLink) {
        try {
          ;({ isDirectory, isFile } = await desk.fs.stat(paths.join(dir, e.name)))
        } catch {
          return
        }
      }
      if (isDirectory) {
        if (!/^[.$]/.test(e.name)) dirs.push(e.name)
      } else if (isFile && MD.test(e.name)) files.push(e.name)
    })
  )
  return { dirs: dirs.sort(byName), files: files.sort(byName) }
}
let dirTurn = 0
export async function openDir(dir: string, { silent = false } = {}) {
  const turn = ++dirTurn
  try {
    const listing = await list(dir)
    if (turn !== dirTurn) return false
    set({ dir, listing })
    if (get().reopen && dir !== web?.loose) set({ reopen: null }) // this is the last folder now
    saved.set("dir", dir)
    await settle()
    return true
  } catch (e) {
    if (!silent) fail(t("Can't open {name}: {why}.", { name: dir, why: explain(e) }))
    return false
  }
}

/** Back to the home screen. Unsaved edits are kept and listed there. */
export async function closeFolder() {
  dirTurn++ // anything still opening is dropped
  fileTurn++
  editor.show(null, "")
  set({ dir: "", listing: { dirs: [], files: [] }, cur: null, anchor: null, dialog: null })
  saved.set("dir", null)
  saved.set("file", null)
  if (!get().reopen) await web?.forgetLastFolder()
}

/* ---------- Files ---------- */
async function read(path: string): Promise<Doc> {
  const [raw, st] = await Promise.all([desk.fs.readFile(path, "utf8"), desk.fs.stat(path)])
  return { path, text: norm(raw), draft: null, crlf: usesCrlf(raw), mtime: st.mtimeMs }
}
let fileTurn = 0
export async function openFile(path: string, anchor: string | null = null) {
  const turn = ++fileTurn
  const k = paths.key(path)
  const cached = get().docs[k]
  if (!cached) {
    try {
      const doc = await read(path)
      set((s) => (s.docs[k] ? s : { docs: { ...s.docs, [k]: doc } }))
    } catch (e) {
      fail(t("Can't open {name}: {why}.", { name: paths.base(path), why: explain(e) }))
      return false
    }
    if (turn !== fileTurn) return false // another file was opened meanwhile
  }
  const doc = get().docs[k]
  if (!paths.same(path, get().cur)) editor.show(k, doc.draft ?? doc.text)
  set({ cur: doc.path, anchor })
  if (doc.untitled) return true // nothing on disk to remember or check
  saved.set("file", doc.path)
  addRecent("files", doc.path)
  if (cached) await checkFile(doc.path)
  return true
}
export async function goToFile(path: string, anchor: string | null = null) {
  try {
    const now = await reach(path)
    if (now == null) return false
    path = now
    const dir = paths.parent(path)
    if (dir && !paths.same(dir, get().dir)) {
      if (isDirty(docOf(get(), path))) await desk.fs.stat(dir) // fails when it is gone
      if (!(await openDir(dir))) return false
    }
  } catch (e) {
    const doc = docOf(get(), path)
    if (!isDirty(doc) || !gone(e)) {
      fail(t("Can't open {name}: {why}.", { name: paths.base(path), why: explain(e) }))
      return false
    }
    // Unsaved edits of a file whose folder is gone: they stay, as a new file.
    path = freeName(paths.base(path))
    moveDoc(doc!.path, path)
    patchDoc(path, { untitled: true, text: "", crlf: false })
    toast.info(t("The folder of {name} no longer exists", { name: path }), { description: t("Saving asks for a new place.") })
  }
  return openFile(path, anchor)
}
/** A link to something that isn't a Markdown file: a folder opens here, and another file is only shown in its folder. */
export async function followLink(path: string) {
  const name = paths.base(path)
  try {
    const st = await desk.fs.stat(path)
    if (st.isDirectory) return void (await openDir(path))
    const show = web ? {} : { action: { label: t("Show in folder"), onClick: () => reveal(path) } }
    toast.info(t("{name} is not a Markdown file", { name }), { id: "link", ...show })
  } catch (e) {
    if (gone(e) && !name.includes(".") && (await desk.fs.exists(path + ".md").catch(() => false))) return void goToFile(path + ".md")
    fail(t("Can't open {name}: {why}.", { name, why: explain(e) }))
  }
}
/** Web: a path from an earlier visit may need the person's permission, and may lead to another path. Null when refused. */
async function reach(path: string) {
  if (!web || docOf(get(), path)?.untitled) return path
  const now = await web.allow(path)
  if (now && now !== path && docOf(get(), path)) moveDoc(path, now)
  return now
}
/** The file is now known under another path. Its edits and undo move along. */
function moveDoc(old: string, path: string) {
  const [from, to] = [paths.key(old), paths.key(path)]
  editor.rename(from, to)
  set((s) => {
    const { [from]: doc, ...docs } = s.docs
    docs[to] = { ...doc, path }
    return { docs, cur: paths.same(old, s.cur) ? path : s.cur }
  })
}
/** A typed, dropped or passed path: a folder or a Markdown file. */
export async function openPath(typed: string) {
  const wanted = typed.trim().replace(/^["']|["']$/g, "")
  if (!wanted) return false
  try {
    const path = await desk.fs.realpath(wanted)
    const st = await desk.fs.stat(path)
    if (st.isDirectory) {
      if (!(await openDir(path))) return false
      addRecent("dirs", path)
      return true
    }
    if (MD.test(path)) return await goToFile(path)
    if (IMPORT.test(path)) return await importFile(path, st.size)
    fail(t("Can't open {name}: it isn't a Markdown, .docx, .txt or .pdf file.", { name: paths.base(path) }))
  } catch (e) {
    fail(t("Can't open {name}: {why}.", { name: wanted, why: explain(e) }))
    if (gone(e)) forgetRecent(wanted)
  }
  return false
}

/** Word, PDF and text files open as a new Markdown file. The original is only read. */
async function importFile(path: string, size: number) {
  const name = paths.base(path)
  if (size > 50e6) throw new Error(t("it is larger than 50 MB"))
  const busy = toast.loading(t("Converting {name}", { name }))
  try {
    const { text, images } = await convert(name, await desk.fs.readFile(path, "base64"))
    const found = Object.keys(images).length
    const file = freeName(name.replace(IMPORT, "") + ".md")
    const doc: Doc = { path: file, text: "", draft: text, crlf: false, mtime: 0, untitled: true }
    if (found) doc.images = images
    if (!web) doc.folder = paths.parent(path) ?? undefined
    editor.forget(paths.key(file))
    set((s) => ({ docs: { ...s.docs, [paths.key(file)]: doc } }))
    if (paths.same(get().cur, file)) set({ cur: null })
    await openFile(file)
    const notes = [t("The original stays as it is.")]
    if (/\.pdf$/i.test(name)) notes.push(t("A PDF doesn't say what is a heading, a list or a table, so check the result. Pictures are left out."))
    if (found) notes.push(web ? t("Saving asks for a folder, because its pictures are saved there too.") : t("Its pictures are saved beside it when you save."))
    toast.success(t("Converted {name}", { name }), { id: busy, description: notes.join(" "), duration: 10_000, closeButton: true })
    return true
  } catch (e) {
    toast.error(t("Can't open {name}: {why}.", { name, why: explain(e) }), { id: busy })
    return false
  }
}
/** Writes the pictures of a converted file, under names that are free there, and returns the text with those names. */
async function saveImages(doc: Doc, dir: string, text: string) {
  const all = Object.entries(doc.images ?? {})
  for (const [name, data] of all) {
    if (!text.includes(linkTo(name))) continue // its link was deleted
    let free = name
    for (let n = 2; await desk.fs.exists(paths.join(dir, free)); n++) free = name.replace(/(\.\w+)$/, `-${n}$1`)
    await desk.fs.createImage(paths.join(dir, free), data)
    text = text.replaceAll(linkTo(name), linkTo(free))
  }
  return text
}

export async function saveFile(path = get().cur, { quiet = false } = {}): Promise<boolean> {
  let doc = path == null ? undefined : docOf(get(), path)
  if (!doc || doc.draft == null) return true
  if (doc.untitled) return saveNew(doc)
  const name = paths.base(doc.path)
  try {
    const at = await reach(doc.path)
    if (at == null) throw new Error("EACCES: refused")
    doc = docOf(get(), at)!
    if (doc.draft == null) return true
    const { path, draft: text, mtime } = doc
    const now = await desk.fs.stat(path).then((s) => s.mtimeMs, (e) => {
      if (gone(e)) return mtime // deleted on disk: saving brings it back
      throw e
    })
    if (Math.abs(now - mtime) > 1) {
      warnChanged(path, now)
      return false
    }
    await desk.fs.writeFile(doc.path, toDisk(text, doc.crlf))
    const { mtimeMs } = await desk.fs.stat(doc.path)
    const latest = docOf(get(), doc.path)! // it may have been edited while saving
    patchDoc(doc.path, { text, mtime: mtimeMs, draft: latest.draft === text ? null : latest.draft })
    toast.dismiss("disk:" + paths.key(doc.path))
    if (!quiet) toast.success(t("Saved {name}", { name }), { id: "saved" })
    return true
  } catch (e) {
    fail(t("Couldn't save {name}: {why}.", { name, why: explain(e) }))
    return false
  }
}
/** Web: a picked file comes without its folder, so with pictures the folder is asked for instead. */
async function placeWithPictures(doc: Doc) {
  const dir = await desk.pickFolder()
  if (!dir) return null
  let path = paths.join(dir, doc.path)
  for (let n = 2; await desk.fs.exists(path); n++) path = paths.join(dir, doc.path.replace(MD, ` ${n}$&`))
  return path
}
/** First save of a blank file: asks for the place, then the file is like any other. */
async function saveNew(doc: Doc): Promise<boolean> {
  try {
    const pictures = Object.keys(doc.images ?? {}).length > 0
    const path = await (web && pictures ? placeWithPictures(doc) : desk.pickNewFile(doc.path, doc.folder ?? (get().dir || undefined)))
    if (!path) return false
    const before = docOf(get(), doc.path)!.draft ?? ""
    const text = pictures ? await saveImages(doc, paths.parent(path)!, before) : before
    if (text !== before) {
      patchDoc(doc.path, { draft: text })
      if (paths.same(doc.path, get().cur)) editor.replace(text)
    }
    await desk.fs.writeFile(path, text)
    const { mtimeMs } = await desk.fs.stat(path)
    const [from, to] = [paths.key(doc.path), paths.key(path)]
    const wasOpen = paths.same(doc.path, get().cur)
    const replacedOpen = paths.same(path, get().cur)
    editor.rename(from, to)
    set((s) => {
      const { [from]: { draft }, ...docs } = s.docs // it may have been edited while saving
      docs[to] = { path, text, draft: draft === text ? null : draft, crlf: false, mtime: mtimeMs }
      return { docs, cur: wasOpen ? path : s.cur }
    })
    if (replacedOpen) editor.replace(text)
    toast.success(t("Saved {name}", { name: paths.base(path) }), { id: "saved" })
    const dir = paths.parent(path)
    if (wasOpen) saved.set("file", path)
    addRecent("files", path)
    if (dir && (wasOpen || paths.same(dir, get().dir))) await openDir(dir)
    return true
  } catch (e) {
    fail(t("Couldn't save {name}: {why}.", { name: doc.path, why: explain(e) }))
    return false
  }
}
export async function saveAll() {
  const dirty = dirtyDocs(get())
  let ok = 0
  for (const d of dirty) if (await saveFile(d.path, { quiet: true })) ok++
  if (ok) toast.success(plural(ok, "Saved 1 file", "Saved {n} files"), { id: "saved" })
  return ok === dirty.length
}

/* ---------- Changes made by other programs ---------- */
/** Says it once; after that a second save replaces the version on disk. */
function warnChanged(path: string, mtime: number) {
  patchDoc(path, { mtime })
  toast.warning(t("{name} changed on disk", { name: paths.base(path) }), {
    id: "disk:" + paths.key(path),
    description: t("Saving again will replace those changes."),
    duration: Infinity,
    closeButton: true,
    action: { label: t("Reload from disk"), onClick: () => reload(path) },
  })
}
async function reload(path: string) {
  try {
    const doc = await read(path)
    patchDoc(path, doc)
    if (paths.same(path, get().cur)) editor.replace(doc.text)
    toast.info(t("Reloaded {name} from disk", { name: paths.base(path) }), { id: "reloaded" })
  } catch (e) {
    fail(t("Couldn't reload {name}: {why}.", { name: paths.base(path), why: explain(e) }))
  }
}
async function checkFile(path: string) {
  const before = docOf(get(), path)
  if (!before) return
  try {
    const { mtimeMs } = await desk.fs.stat(path)
    const doc = docOf(get(), path)!
    if (doc.mtime !== before.mtime || Math.abs(mtimeMs - doc.mtime) <= 1) return
    if (doc.draft == null) return await reload(path)
    const disk = await read(path)
    if (disk.text === docOf(get(), path)!.draft) patchDoc(path, disk) // recovered edits that had been saved after all
    else warnChanged(path, mtimeMs)
  } catch {}
}
async function checkDisk() {
  const { dir, cur } = get()
  if (dir) await openDir(dir, { silent: true })
  if (cur) await checkFile(cur)
}

/* ---------- Unsaved edits that survive a crash ---------- */
/** A name for a file without a place, that no other one has. */
function freeName(name: string) {
  const { docs } = get()
  let path = name
  for (let n = 2; isDirty(docs[paths.key(path)]); n++) path = name.replace(MD, ` ${n}$&`)
  return path
}
async function recoverDrafts(again = true) {
  const { count, waiting } = await drafts.recover((key, doc) => {
    if (doc.untitled) doc.path = freeName(doc.path)
    else if (isDirty(docOf(get(), doc.path))) return null
    key = paths.key(doc.path)
    const open = paths.same(doc.path, get().cur)
    set((s) => ({ docs: { ...s.docs, [key]: doc } }))
    if (open) editor.replace(doc.draft!)
    return key
  })
  if (count) toast.info(plural(count, "Recovered 1 file with unsaved changes", "Recovered {n} files with unsaved changes"), { id: "recovered", duration: 10_000 })
  // After a reload, the page that was here before may still be closing.
  if (waiting && again) setTimeout(() => recoverDrafts(false), 500)
}
/** Back to the last saved version. Undo brings the edits back. */
export function discardChanges() {
  const doc = docOf(get())
  if (!isDirty(doc)) return
  patchDoc(doc!.path, { draft: null })
  editor.replace(doc!.text)
  toast.dismiss("disk:" + paths.key(doc!.path))
  toast.info(t("Discarded the changes in {name}", { name: paths.base(doc!.path) }), { id: "discarded", description: t("{keys} in the source brings them back.", { keys: mod + "Z" }) })
  if (!doc!.untitled) checkFile(doc!.path)
}

/* ---------- Pictures from the clipboard ---------- */
const PICTURES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" }
/** Saves the picture beside the open file and links to it at the cursor. */
export async function pasteImage(image: File) {
  const doc = docOf(get())
  if (!doc) return
  const dir = paths.parent(doc.path)
  if (doc.untitled || !dir) return fail(t("Can't paste the image: save this file first, so that the image can go beside it."))
  if (dir === web?.loose) return fail(t("Can't paste the image: choose Show its folder first, so that the image can go beside this file."))
  const ext = PICTURES[image.type]
  if (!ext) return fail(t("Can't paste the image: only PNG, JPEG, GIF and WebP images can be pasted."))
  if (image.size > 8e6) return fail(t("Can't paste the image: it is larger than 8 MB."))
  try {
    const data = await new Promise<string>((resolve, reject) => {
      const r = new FileReader()
      r.onload = () => resolve(String(r.result))
      r.onerror = () => reject(r.error)
      r.readAsDataURL(image)
    })
    const stem = paths.base(doc.path).replace(MD, "")
    let name = ""
    for (let n = 1; !name || (await desk.fs.exists(paths.join(dir, name))); n++) name = `${stem}-image-${n}.${ext}`
    await desk.fs.createImage(paths.join(dir, name), data.slice(data.indexOf(",") + 1))
    if (paths.same(doc.path, get().cur)) editor.insert(`![](${linkTo(name)})`)
    toast.success(t("Saved {name}", { name }), { id: "saved", description: t("The image is beside this file.") })
  } catch (e) {
    fail(t("Couldn't save the image: {why}.", { why: explain(e) }))
  }
}

/* ---------- New file ---------- */
/** An empty file to write in straight away. It gets a name and a place at the first save. */
export async function newBlank() {
  const { docs, layout } = get()
  const path = freeName(t("Untitled") + ".md")
  const k = paths.key(path)
  if (!docs[k]) set((s) => ({ docs: { ...s.docs, [k]: { path, text: "", draft: null, crlf: false, mtime: 0, untitled: true } } }))
  if (layout.hidden.includes("source")) toggleColumn("source")
  await openFile(path)
  requestAnimationFrame(() => editor.focus()) // the columns may only just be appearing
}
/** Returns what is wrong with the name, or null once the file is created and open. */
export async function createFile(typed: string): Promise<string | null> {
  let name = typed.trim()
  if (!name) return t("Enter a file name.")
  const bad = badFileName(name)
  if (bad) return bad
  if (!MD.test(name)) name += ".md"
  const { dir } = get()
  const path = paths.join(dir, name)
  try {
    if (await desk.fs.exists(path)) return t("{name} already exists in this folder.", { name })
    await desk.fs.createFile(path, `# ${name.replace(MD, "")}\n`)
  } catch (e) {
    return t("Couldn't create {name}: {why}.", { name, why: explain(e) })
  }
  await openDir(dir)
  await openFile(path)
  return null
}

/* ---------- Settings ---------- */
export function setLayout(patch: Partial<State["layout"]>) {
  set((s) => ({ layout: { ...s.layout, ...patch } }))
  saved.set("layout", get().layout)
}
/** False on the home screen, where these have nothing to show. */
const isOpen = () => !!(get().dir || get().cur)
export function toggleColumn(c: Column) {
  const { hidden } = get().layout
  if (hidden.includes(c)) setLayout({ hidden: hidden.filter((h) => h !== c) })
  else if (hidden.length < 2) setLayout({ hidden: [...hidden, c] })
  else toast.info(t("At least one column stays open."), { id: "columns" })
}
export function toggleWrap() {
  const wrap = !get().wrap
  set({ wrap })
  saved.set("wrap", wrap)
  editor.setWrap(wrap)
}
export async function setTheme(theme: ThemeMode) {
  set({ theme })
  await desk.setTheme(theme)
}
let systemLanguages: string[] = []
/** Before the first drawing, so that nothing shows in another language first. */
export async function startLanguage() {
  const { mode, system } = await desk.getLanguage()
  systemLanguages = system
  setWords(pickLanguage(mode, system))
  set({ language: mode })
}
export async function setLanguage(mode: LanguageMode) {
  setWords(pickLanguage(mode, systemLanguages))
  set({ language: mode })
  editor.redraw()
  await desk.setLanguage(mode)
}
export function find(replace: boolean) {
  const { cur, dialog, layout } = get()
  if (!cur || dialog) return
  if (layout.hidden.includes("source")) toggleColumn("source")
  requestAnimationFrame(() => editor.find(replace)) // the column may only just be appearing
}
export const setDialog = (dialog: State["dialog"]) => set({ dialog })
export const clearAnchor = () => set({ anchor: null })

/* ---------- Menu, window and start ---------- */
const from = () => get().dir || undefined
/** Files opened on their own move into the folder that turns out to hold them, with their edits and undo. */
async function settle() {
  if (!web) return
  for (const { path: old } of Object.values(get().docs)) {
    if (!paths.same(paths.parent(old), web.loose)) continue
    const path = await web.settle(old)
    if (!path) continue
    if (paths.same(old, get().cur)) saved.set("file", path)
    editRecent((r) => ({ ...r, files: r.files.map((p) => (paths.same(p, old) ? path : p)) }))
    moveDoc(old, path)
  }
}
export async function showFolder() {
  const { cur } = get()
  if (!cur) return
  const path = await web!.folderOf(cur).catch((e) => void fail(t("Can't show the folder of {name}: {why}.", { name: paths.base(cur), why: explain(e) })))
  if (path) await goToFile(path)
}
export async function pickFolder() {
  const p = await desk.pickFolder(from()).catch((e) => void fail(t("Can't open the folder: {why}.", { why: explain(e) })))
  if (p) await openPath(p)
}
export async function pickFile() {
  const p = await desk.pickFile(from()).catch((e) => void fail(t("Can't open the file: {why}.", { why: explain(e) })))
  if (p) await openPath(p)
}
export const reveal = (path: string) => desk.reveal(path).catch((e) => fail(t("Can't show {name}: {why}.", { name: paths.base(path), why: explain(e) })))

const MENU: Record<string, () => unknown> = {
  "new-file": () => (get().dir ? setDialog("new-file") : newBlank()),
  "open-folder": pickFolder,
  "open-file": pickFile,
  "close-folder": closeFolder,
  // main.js sends these to the default browser.
  "check-updates": () => checkForUpdates(),
  "whats-new": () => void window.open(links["whats-new"]),
  "report-bug": () => void window.open(links["report-bug"]),
  "suggest-idea": () => void window.open(links["suggest-idea"]),
  "quick-open": () => get().dir && setDialog("quick-open"),
  find: () => find(false),
  replace: () => find(true),
  headings: () => get().cur && setDialog("headings"),
  bold: () => get().cur && editor.bold(),
  italic: () => get().cur && editor.italic(),
  link: () => get().cur && editor.link(),
  print: () => print(),
  "save-pdf": () => savePdf(),
  discard: discardChanges,
  "discard-and-close": async () => {
    await drafts.discardAll()
    desk.closeNow()
  },
  save: () => saveFile(),
  "save-all": saveAll,
  "save-all-and-close": async () => {
    if (!(await saveAll())) return
    await drafts.flush()
    desk.closeNow()
  },
  reveal: () => {
    const { cur, dir } = get()
    const path = cur && !docOf(get())?.untitled ? cur : dir
    if (path) reveal(path)
  },
  ...Object.fromEntries((["system", "en", "es", "fr", "pt"] satisfies ("system" | Language)[]).map((l) => ["language-" + l, () => setLanguage(l)])),
  "toggle-files": () => isOpen() && toggleColumn("files"),
  "toggle-source": () => isOpen() && toggleColumn("source"),
  "toggle-preview": () => isOpen() && toggleColumn("preview"),
  "toggle-wrap": () => isOpen() && toggleWrap(),
}

/** Connects the store to the window. Returns the clean-up. */
export function connect() {
  editor.setWrap(get().wrap)
  let sent = -1
  const showDirty = () => {
    const s = get()
    document.title = s.cur ? `${isDirty(docOf(s)) ? "● " : ""}${paths.base(s.cur)} - Markdown Desk` : "Markdown Desk"
    const n = dirtyDocs(s).length
    if (n !== sent) desk.setDirty((sent = n))
  }
  let docs: State["docs"] | null = null
  const keepDrafts = () => {
    if (docs === get().docs) return
    docs = get().docs
    drafts.keep(new Map(Object.entries(docs).filter(([, d]) => isDirty(d))))
  }
  const files = (e: DragEvent) => e.dataTransfer?.types.includes("Files")
  const over = (e: DragEvent) => {
    if (!files(e)) return
    e.preventDefault()
    e.stopPropagation()
    e.dataTransfer!.dropEffect = "copy"
  }
  const drop = (e: DragEvent) => {
    if (!files(e)) return
    e.preventDefault()
    e.stopPropagation()
    if (web) {
      const item = [...e.dataTransfer!.items].find((i) => i.kind === "file")
      if (item) web.pathForDrop(item).then((p) => { if (p) openPath(p) }, (err) => fail(t("Can't open that: {why}.", { why: explain(err) })))
      return
    }
    const file = e.dataTransfer!.files[0]
    const path = file && desk.pathForFile(file)
    if (path) openPath(path)
  }
  addEventListener("focus", checkDisk)
  addEventListener("blur", drafts.flush)
  addEventListener("pagehide", drafts.flush)
  addEventListener("dragover", over, true)
  addEventListener("drop", drop, true)
  const off = [
    useDesk.subscribe(showDirty),
    useDesk.subscribe(keepDrafts),
    web?.onUpdate(() => set({ updateReady: true })) ?? keepLooking(),
    desk.onMenu((action) => MENU[action]?.()),
    desk.onOpenPath((p) => started.then(() => openPath(p))),
    () => removeEventListener("focus", checkDisk),
    () => removeEventListener("blur", drafts.flush),
    () => removeEventListener("pagehide", drafts.flush),
    () => removeEventListener("dragover", over, true),
    () => removeEventListener("drop", drop, true),
  ]
  showDirty()
  return () => off.forEach((f) => f())
}
async function restore() {
  const dir = saved.get<string | null>("dir", null)
  const file = saved.get<string | null>("file", null)
  if (!dir || !(await openDir(dir, { silent: true }))) return false
  if (!get().recent.dirs.length) addRecent("dirs", dir)
  if (file && paths.same(paths.parent(file), dir) && get().listing.files.some((n) => paths.same(paths.join(dir, n), file)))
    await openFile(file)
  return true
}
let done = () => {}
/** A path that arrives while the last folder is being restored waits for it. */
const started = new Promise<void>((r) => (done = r))
export async function start() {
  set({ theme: await desk.getTheme() })
  await recoverDrafts()
  const asked = await desk.initialPath()
  if (!asked || !(await openPath(asked))) {
    const last = await web?.lastFolder()
    if (last && !last.granted) set({ reopen: last.name })
    else if (!(await restore()) && last) await openDir(last.path, { silent: true })
  }
  set({ ready: true })
  done()
}
/** Web: asks the browser for the last folder again. */
export async function reopen() {
  try {
    if (!(await web!.allowLastFolder())) return
    const last = (await web!.lastFolder())!
    if (!(await restore())) await openDir(last.path)
    set({ reopen: null })
  } catch (e) {
    fail(t("Can't open {name}: {why}.", { name: get().reopen!, why: explain(e) }))
  }
}

/** The editor reports every edit here. */
export function onEdit(value: string) {
  const doc = docOf(get())
  if (doc) patchDoc(doc.path, { draft: value === doc.text ? null : value })
}
