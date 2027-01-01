// Markdown to a shadow root, so file content and app styles can't affect each other. Ported from v1.
import DOMPurify from "dompurify"
import { marked } from "marked"
import { toast } from "sonner"
import css from "./preview.css?inline"
import { diagram, type Diagram } from "@/lib/diagram"
import { highlight, type Token } from "@/lib/highlight"
import { t } from "@/lib/i18n"
import { MD, slug, splitFrontMatter } from "@/lib/text"
import { desk, docOf, goToFile, paths, useDesk } from "@/store"

const MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  svg: "image/svg+xml", bmp: "image/bmp", avif: "image/avif", ico: "image/x-icon",
}
const IMAGE_CAP = 8e6

const purify = DOMPurify(window)
purify.addHook("afterSanitizeAttributes", (n) => {
  if (n.tagName === "INPUT") {
    if (n.getAttribute("type") !== "checkbox") n.remove()
    else n.setAttribute("disabled", "")
  }
})
const sanitize = (html: string) =>
  purify.sanitize(html, {
    FORBID_TAGS: ["style", "form", "button", "select", "textarea", "option", "iframe", "video", "audio"],
    FORBID_ATTR: ["style", "color", "bgcolor", "id", "name", "srcset"],
    RETURN_DOM_FRAGMENT: true,
  })

const host = document.createElement("div")
const shadow = host.attachShadow({ mode: "open" })
const style = document.createElement("style")
style.textContent = css
const article = document.createElement("article")
shadow.append(style, article)

const decode = (s: string) => {
  try {
    return decodeURIComponent(s)
  } catch {
    return s
  }
}
const codeCache = new Map<string, Token[][]>()
function paint(code: HTMLElement, lines: Token[][]) {
  code.replaceChildren(
    ...lines.flatMap((line, i) => {
      const spans: Node[] = line.map((tk) => {
        const s = document.createElement("span")
        s.textContent = tk.content
        if (tk.light) s.style.setProperty("--l", tk.light)
        if (tk.dark) s.style.setProperty("--d", tk.dark)
        return s
      })
      return i ? [document.createTextNode("\n"), ...spans] : spans
    })
  )
}
function colour(code: HTMLElement) {
  const lang = /(?:^|\s)language-(\S+)/.exec(code.className)?.[1]
  if (!lang) return
  const text = code.textContent!.replace(/\n$/, "")
  const key = lang + "\n" + text
  const hit = codeCache.get(key)
  if (hit) return void paint(code, hit)
  return highlight(text, lang).then((lines) => {
    if (!lines) return
    if (codeCache.size > 300) codeCache.clear()
    codeCache.set(key, lines)
    paint(code, lines)
  }, () => {})
}

const diagrams = new Map<string, Diagram>()
function showDiagram(pre: HTMLElement, d: Diagram) {
  if ("error" in d) {
    pre.after(Object.assign(document.createElement("p"), { className: "problem", textContent: t("Diagram not drawn: {why}", { why: d.error }) }))
    return
  }
  const box = Object.assign(document.createElement("div"), { className: "diagram" })
  for (const theme of ["light", "dark"] as const)
    box.append(Object.assign(new Image(d.width, d.height), { className: theme, alt: t("Diagram"), src: d[theme] }))
  pre.replaceWith(box)
}
/** A block that can't be drawn stays as code, with the reason below it. */
function draw(code: HTMLElement) {
  const pre = code.parentElement!
  const text = code.textContent!
  if (!text.trim()) return
  const hit = diagrams.get(text)
  if (hit) return showDiagram(pre, hit) // at once, so typing elsewhere doesn't make it flicker
  return diagram(text).then(
    (d) => {
      if (diagrams.size > 100) diagrams.clear()
      diagrams.set(text, d)
      showDiagram(pre, d)
    },
    () => showDiagram(pre, { error: t("a part of the app couldn't be loaded") })
  )
}

const images = new Map<string, { mtime: number; url: string }>()
async function localImage(img: HTMLImageElement, dir: string) {
  const src = img.getAttribute("src") || ""
  if (/^(data:|https?:)/i.test(src)) return
  img.removeAttribute("src")
  const rel = decode(src.split("#")[0].split("?")[0])
  if (/^[a-z][a-z0-9+.-]*:/i.test(rel) && !/^[A-Za-z]:[\\/]/.test(rel)) return
  const path = paths.resolve(dir, rel)
  const mime = MIME[(rel.split(".").pop() || "").toLowerCase()]
  if (!path || !mime) return
  if (!paths.mayLead(dir, path)) {
    img.alt = `[${t("image not shown, it is on another network share: {name}", { name: rel })}]`
    return
  }
  const waiting = docOf(useDesk.getState())?.images?.[rel] // of a converted file that isn't saved yet
  if (waiting) return void (img.src = `data:${mime};base64,${waiting}`)
  const old = images.get(path)
  if (old) img.src = old.url // shown at once, so typing doesn't make it flicker
  try {
    const st = await desk.fs.stat(path)
    if (old?.mtime === st.mtimeMs) return
    if (st.size > IMAGE_CAP) {
      img.alt = `[${t("image not shown, larger than 8 MB: {name}", { name: rel })}]`
      return
    }
    const url = `data:${mime};base64,${await desk.fs.readFile(path, "base64")}`
    images.set(path, { mtime: st.mtimeMs, url })
    img.src = url
  } catch {
    img.removeAttribute("src")
    img.alt = `[${t("image not found: {name}", { name: rel })}]`
  }
}

let dir = ""
export const preview = {
  mount(el: HTMLElement) {
    el.append(host)
    return () => host.remove()
  },
  /** Drawn at once; resolves when code colours and local images are in as well. */
  render(text: string, folder: string): Promise<unknown> {
    dir = folder
    const { front, body } = splitFrontMatter(text)
    article.replaceChildren(sanitize(marked.parse(body, { gfm: true, async: false })) ?? "")
    if (front != null) article.prepend(Object.assign(document.createElement("pre"), { className: "front", textContent: front }))
    const seen = new Map<string, number>()
    for (const h of article.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
      const s = slug(h.textContent!) || "section"
      const n = seen.get(s) || 0
      seen.set(s, n + 1)
      h.id = n ? `${s}-${n}` : s
    }
    for (const t of article.querySelectorAll("table")) {
      const w = Object.assign(document.createElement("div"), { className: "tw" })
      t.replaceWith(w)
      w.append(t)
    }
    for (const box of article.querySelectorAll("input[type=checkbox]")) box.closest("li")?.classList.add("task")
    const blocks = [...article.querySelectorAll<HTMLElement>("pre > code")]
    const pictures = [...article.querySelectorAll("img")]
    return Promise.all([
      ...blocks.map((code) => (/(?:^|\s)language-mermaid(?:\s|$)/i.test(code.className) ? draw(code) : colour(code))),
      ...pictures.map((img) => localImage(img, dir)),
    ])
  },
  /** Styles and content, for paper. */
  copy: () => [style.cloneNode(true), article.cloneNode(true)],
  /** The nth heading outside lists and quotes, as lib/headings counts them. */
  goToHeading(n: number) {
    const all = [...article.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter((h) => !h.closest("li,blockquote"))
    all[n]?.scrollIntoView({ block: "start" })
  },
  goTo(anchor: string) {
    shadow.getElementById(anchor)?.scrollIntoView({ block: "start" })
  },
}

article.addEventListener("click", (e) => {
  const a = (e.target as Element).closest("a")
  if (!a) return
  e.preventDefault()
  const href = a.getAttribute("href") || ""
  if (/^(https?|mailto):/i.test(href)) {
    window.open(href, "_blank", "noopener") // on the desktop main.js hands it to the default browser
    return
  }
  const [file, hash] = href.split("#")
  const anchor = hash ? decode(hash) : null
  if (!file) {
    if (anchor) preview.goTo(anchor)
    return
  }
  const rel = decode(file.split("?")[0])
  const path = MD.test(rel) ? paths.resolve(dir, rel) : null
  if (!path) return
  if (paths.mayLead(dir, path)) goToFile(path, anchor)
  else toast.error(t("Can't open {name}: {why}.", { name: paths.base(path), why: t("it is on another network share, and a document can't lead there") }))
})
// Middle-click would otherwise ask for a new window.
article.addEventListener("auxclick", (e) => {
  if ((e.target as Element).closest("a")) e.preventDefault()
})
