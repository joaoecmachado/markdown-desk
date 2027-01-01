// Markdown to a shadow root, so file content and app styles can't affect each other. Ported from v1.
import DOMPurify from "dompurify"
import { toast } from "sonner"
import css from "./preview.css?inline"
import { diagram, type Diagram } from "@/lib/diagram"
import { highlight, type Token } from "@/lib/highlight"
import { emoji } from "@/lib/emoji"
import { t } from "@/lib/i18n"
import { markdown } from "@/lib/markdown"
import { math } from "@/lib/math"
import { MD, slug, splitFrontMatter } from "@/lib/text"
import { desk, docOf, followLink, goToFile, paths, useDesk } from "@/store"

const MIME: Record<string, string> = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  svg: "image/svg+xml", bmp: "image/bmp", avif: "image/avif", ico: "image/x-icon",
}
const IMAGE_CAP = 8e6

const purify = DOMPurify(window)
// The document's own ids could clash with ours, so they are kept under another name, for links to them.
purify.addHook("beforeSanitizeAttributes", (n) => {
  const id = n.getAttribute?.("id") || (n.tagName === "A" && n.getAttribute("name"))
  if (id) n.setAttribute("data-anchor", id)
})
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
const mathStyle = document.createElement("style") // filled at the first formula
shadow.append(style, mathStyle, article)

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

// KaTeX places its parts with inline styles, so its result may keep them. It writes all its HTML itself: a formula can't add any.
const sanitizeMath = (html: string) => purify.sanitize(html, { RETURN_DOM_FRAGMENT: true })
/** A wrong formula stays as it was written. */
const formulas = new Map<string, string | { error: string }>()
function formula(el: HTMLElement) {
  const tex = el.textContent!
  const display = el.matches("div, .display")
  const key = display + tex
  const show = (r: string | { error: string }) => {
    if (typeof r === "string") el.replaceChildren(sanitizeMath(r) ?? "")
    else {
      el.classList.add("wrong")
      el.textContent = display ? `$$${tex}$$` : `$${tex}$`
      el.title = r.error
    }
  }
  const hit = formulas.get(key)
  if (hit) return show(hit)
  return math(tex, display)
    .then((r) => {
      mathStyle.textContent ||= r.css
      return r.html
    })
    .catch((e) => ({ error: String(e?.message ?? e).split("\n")[0] }))
    .then((r) => {
      if (formulas.size > 500) formulas.clear()
      if (typeof r === "string" || r.error.startsWith("KaTeX")) formulas.set(key, r)
      show(r)
    })
}

// Lucide icons, as drawn by lucide-react for the rest of the app.
const ALERTS = {
  NOTE: { label: () => t("Note"), icon: "M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M12 16v-4M12 8h.01" },
  TIP: { label: () => t("Tip"), icon: "M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4" },
  IMPORTANT: { label: () => t("Important"), icon: "M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2zM12 15h.01M12 7v4" },
  WARNING: { label: () => t("Warning"), icon: "M21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01" },
  CAUTION: { label: () => t("Caution"), icon: "M12 16h.01M12 8v4M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z" },
}
/** A quote that starts with [!NOTE] and the like, as on GitHub. */
function alerts() {
  for (const quote of article.querySelectorAll("blockquote")) {
    const p = quote.firstElementChild
    const first = p?.firstChild
    const m = p?.tagName === "P" && first instanceof Text && /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*(?:\n|$)/i.exec(first.data)
    if (!m) continue
    const kind = m[1].toUpperCase() as keyof typeof ALERTS
    first.data = first.data.slice(m[0].length)
    if (first.nextSibling instanceof HTMLBRElement && !first.data) first.nextSibling.remove()
    if (!p.textContent!.trim() && !p.childElementCount) p.remove()
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg")
    svg.setAttribute("viewBox", "0 0 24 24")
    svg.setAttribute("aria-hidden", "true")
    const path = document.createElementNS(svg.namespaceURI!, "path")
    path.setAttribute("d", ALERTS[kind].icon)
    svg.append(path)
    const title = Object.assign(document.createElement("p"), { className: "title" })
    title.append(svg, ALERTS[kind].label())
    quote.prepend(title)
    quote.classList.add("alert", kind.toLowerCase())
  }
}

/** Numbered by first use and listed at the end. One that is never used is left out, and a mark without a text stays as typed. */
function footnotes() {
  const texts = new Map<string, HTMLElement>()
  for (const el of article.querySelectorAll<HTMLElement>("div[data-footnote]")) {
    const name = el.dataset.footnote!.toLowerCase()
    if (!texts.has(name)) texts.set(name, el)
    el.remove()
  }
  const used: string[] = []
  const list = document.createElement("ol")
  const mark = (ref: HTMLElement) => {
    const name = ref.dataset.footnoteRef!
    const text = texts.get(name.toLowerCase())
    if (!text) return ref.replaceWith(`[^${name}]`)
    let n = used.indexOf(name.toLowerCase()) + 1
    const back = n === 0
    if (back) {
      n = used.push(name.toLowerCase())
      const li = document.createElement("li")
      li.id = `footnote:${n}`
      li.append(...text.childNodes)
      const last = li.lastElementChild?.tagName === "P" ? li.lastElementChild : li
      const a = Object.assign(document.createElement("a"), { href: `#footnote-mark:${n}`, textContent: "↩", className: "back" })
      a.setAttribute("aria-label", t("Back to the text"))
      last.append(" ", a)
      list.append(li)
    }
    const a = Object.assign(document.createElement("a"), { href: `#footnote:${n}`, textContent: String(n) })
    if (back) a.id = `footnote-mark:${n}`
    ref.replaceChildren(a)
  }
  for (const ref of article.querySelectorAll<HTMLElement>("sup[data-footnote-ref]")) mark(ref)
  // Notes can have marks of their own, which add more notes.
  for (let i = 0; i < list.children.length; i++) for (const ref of list.children[i].querySelectorAll<HTMLElement>("sup[data-footnote-ref]")) mark(ref)
  if (!used.length) return
  const section = Object.assign(document.createElement("section"), { className: "footnotes" })
  section.setAttribute("aria-label", t("Footnotes"))
  section.append(list)
  article.append(section)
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
    article.replaceChildren(sanitize(markdown.parse(body, { async: false })) ?? "")
    if (front != null) article.prepend(Object.assign(document.createElement("pre"), { className: "front", textContent: front }))
    const seen = new Map<string, number>()
    for (const h of article.querySelectorAll("h1,h2,h3,h4,h5,h6")) {
      const s = slug(h.textContent!) || "section"
      const n = seen.get(s) || 0
      seen.set(s, n + 1)
      h.id = n ? `${s}-${n}` : s
    }
    footnotes() // after the headings got their ids, so that a mark isn't part of one
    alerts()
    for (const t of article.querySelectorAll("table")) {
      const w = Object.assign(document.createElement("div"), { className: "tw" })
      t.replaceWith(w)
      w.append(t)
    }
    for (const box of article.querySelectorAll("input[type=checkbox]")) box.closest("li")?.classList.add("task")
    for (const code of article.querySelectorAll("pre > code.language-math"))
      code.parentElement!.replaceWith(Object.assign(document.createElement("div"), { className: "math", textContent: code.textContent!.trim() }))
    const blocks = [...article.querySelectorAll<HTMLElement>("pre > code")]
    const pictures = [...article.querySelectorAll("img")]
    return Promise.all([
      ...blocks.map((code) => (/(?:^|\s)language-mermaid(?:\s|$)/i.test(code.className) ? draw(code) : colour(code))),
      ...[...article.querySelectorAll<HTMLElement>(".math")].map(formula),
      emoji(article),
      ...pictures.map((img) => localImage(img, dir)),
    ])
  },
  /** Styles and content, for paper. */
  copy: () => [style.cloneNode(true), mathStyle.cloneNode(true), article.cloneNode(true)],
  /** The nth heading outside lists and quotes, as lib/headings counts them. */
  goToHeading(n: number) {
    const all = [...article.querySelectorAll("h1,h2,h3,h4,h5,h6")].filter((h) => !h.closest("li,blockquote"))
    all[n]?.scrollIntoView({ block: "start" })
  },
  goTo(anchor: string) {
    const named = () => [...article.querySelectorAll<HTMLElement>("[data-anchor]")].find((e) => e.dataset.anchor === anchor)
    ;(shadow.getElementById(anchor) ?? named())?.scrollIntoView({ block: "start" })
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
  const path = /^[a-z][a-z0-9+.-]+:/i.test(rel) ? null : paths.resolve(dir, rel)
  if (!path) return
  if (paths.mayLead(dir, path)) MD.test(path) ? goToFile(path, anchor) : followLink(path)
  else toast.error(t("Can't open {name}: {why}.", { name: paths.base(path), why: t("it is on another network share, and a document can't lead there") }))
})
// Middle-click would otherwise ask for a new window.
article.addEventListener("auxclick", (e) => {
  if ((e.target as Element).closest("a")) e.preventDefault()
})
