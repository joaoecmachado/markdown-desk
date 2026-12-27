// Word, PDF and plain text files to Markdown, all on this computer. Loaded only when such a file is opened.
import { t } from "@/lib/i18n"
import { norm } from "@/lib/text"

export const IMPORT = /\.(docx|txt|pdf)$/i
/** images: file name to base64. The text links to them by name, and they are saved beside it. */
export type Converted = { text: string; images: Record<string, string> }

export async function convert(name: string, base64: string): Promise<Converted> {
  const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))
  const [, stem, ext] = /^(.*)\.(\w+)$/.exec(name)!
  switch (ext.toLowerCase()) {
    case "docx": return fromWord(data, stem)
    case "pdf": return { text: await fromPdf(data), images: {} }
    default: return { text: fromText(decodeText(data)), images: {} }
  }
}
export const linkTo = (name: string) => encodeURIComponent(name).replace(/[()]/g, (c) => (c === "(" ? "%28" : "%29"))

/* ---------- Plain text ---------- */
export function decodeText(data: Uint8Array): string {
  const as = (label: string, fatal = false) => new TextDecoder(label, { fatal }).decode(data)
  if (data[0] === 0xff && data[1] === 0xfe) return as("utf-16le")
  if (data[0] === 0xfe && data[1] === 0xff) return as("utf-16be")
  try {
    return as("utf-8", true)
  } catch {
    return as("windows-1252") // what older Windows programs write in Western Europe
  }
}
const ITEM = /^\s*(?:[-*+]|\d+[.)])\s/
/** Keeps the words and the line breaks; only what Markdown would read differently is changed. */
export function fromText(raw: string): string {
  const blocks = norm(raw).replace(/^\uFEFF/, "").replace(/\f/g, "\n").split(/\n(?:[ \t]*\n)+/)
  const lengths = blocks.flatMap((b) => b.split("\n").slice(0, -1).map((l) => l.trim().length))
  const widest = Math.max(0, ...lengths)
  // Text wrapped at a fixed width: its line breaks mean nothing.
  const wrapped = widest >= 50 && widest <= 100 && lengths.filter((n) => n > widest * 0.7).length > lengths.length * 0.8
  const out = blocks.map((block) => {
    const lines = block.split("\n").map((l) => l.trimEnd().replace(/^(\s*)[•◦▪·‣]\s*/, "$1- ").replace(/<(?=[a-z/!?])/gi, "\\<"))
    if (/^\s/.test(lines[0]) && !lines.slice(1).some((l) => /^\s/.test(l)) && !ITEM.test(lines[0])) lines[0] = lines[0].trimStart()
    return lines
      .map((l, i) => (i === lines.length - 1 || wrapped || !l || ITEM.test(l) || ITEM.test(lines[i + 1]) || /^\s*([-=_*#|>])/.test(l + lines[i + 1]) ? l : l + "  "))
      .join("\n")
  })
  return out.join("\n\n").trim() + "\n"
}

/* ---------- Word ---------- */
const PICTURES: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp" }
async function fromWord(data: Uint8Array, stem: string): Promise<Converted> {
  const [{ default: mammoth }, { default: Turndown }, { gfm }] = await Promise.all([
    import("mammoth"), import("turndown"), import("@joplin/turndown-plugin-gfm"),
  ])
  const images: Record<string, string> = {}
  let html: string
  try {
    ;({ value: html } = await mammoth.convertToHtml({ arrayBuffer: data.buffer as ArrayBuffer }, {
      styleMap: ["p[style-name='Title'] => h1:fresh", "p[style-name='Subtitle'] => p > em:fresh", "p[style-name='Code'] => pre:separator('\n')", "strike => del"],
      convertImage: mammoth.images.imgElement(async (image) => {
        const ext = PICTURES[image.contentType]
        if (!ext) return { src: "" }
        const name = `${stem}-image-${Object.keys(images).length + 1}.${ext}`
        images[name] = await image.readAsBase64String()
        return { src: linkTo(name) }
      }),
    }))
  } catch {
    throw new Error(t("it isn't a Word document, or it has a password"))
  }
  const doc = new DOMParser().parseFromString(html, "text/html") // nothing in it runs or loads
  for (const img of doc.querySelectorAll("img:not([src]), img[src='']")) img.remove()
  for (const a of doc.querySelectorAll("a[href^='#']")) {
    if (/^↑/.test(a.textContent!)) a.remove() // the way back from a footnote
    else a.replaceWith(...a.childNodes) // contents pages and footnotes: Markdown has no such places
  }
  for (const a of doc.querySelectorAll("a:not([href])")) a.replaceWith(...a.childNodes)
  for (const cell of doc.querySelectorAll("td, th")) {
    // A Markdown cell is one line.
    const parts = [...cell.querySelectorAll("p, li")]
    if (!parts.length) continue
    const line = parts.flatMap((p, i) => [...(i ? [doc.createElement("br")] : []), ...p.childNodes])
    cell.replaceChildren(...line)
  }
  // Bold inside a heading or a header row says nothing more.
  for (const b of doc.querySelectorAll("h1 strong, h2 strong, h3 strong, h4 strong, h5 strong, h6 strong, tr:first-child > td strong")) b.replaceWith(...b.childNodes)

  const down = new Turndown({ headingStyle: "atx", bulletListMarker: "-", codeBlockStyle: "fenced", emDelimiter: "*", hr: "---" })
  // Text that looks like HTML stays text.
  const escape = down.escape.bind(down)
  down.escape = (s) => escape(s).replace(/<(?=[a-z/!?])/gi, "\\<")
  for (const img of doc.querySelectorAll("img[alt]")) img.setAttribute("alt", img.getAttribute("alt")!.replace(/[[\]<>]/g, " "))
  down.use(gfm)
  down.addRule("item", {
    filter: "li",
    replacement(content, node, options) {
      const list = node.parentNode as HTMLElement
      const mark = list.nodeName === "OL" ? `${Number(list.getAttribute("start") ?? 1) + [...list.children].indexOf(node as Element)}. ` : `${options.bulletListMarker} `
      return mark + content.trim().replace(/\n/g, "\n" + " ".repeat(mark.length)) + (node.nextSibling ? "\n" : "")
    },
  })
  const text = down.turndown(doc.body).replace(/[ \t]+$/gm, (s) => (s === "  " ? s : "")).replace(/\n{3,}/g, "\n\n").trim() + "\n"
  return { text, images }
}

/* ---------- PDF: only knows where each piece of text is, so the structure is worked out from sizes and distances ---------- */
type Cell = { text: string; x: number; right: number }
/** cells: the parts with wide gaps between them, as in a table row. */
export type Line = Cell & { y: number; size: number; page: number; cells: Cell[] }

async function fromPdf(data: Uint8Array): Promise<string> {
  // In this thread: a page opened from a file can't start pdf.js's worker.
  const [pdf, worker] = await Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.mjs")])
  ;(globalThis as { pdfjsWorker?: unknown }).pdfjsWorker = worker
  const task = pdf.getDocument({ data, verbosity: 0, useWorkerFetch: false, useWasm: false, disableFontFace: true, useSystemFonts: false })
  try {
    const doc = await task.promise
    const lines: Line[] = []
    for (let page = 1; page <= doc.numPages; page++) {
      const p = await doc.getPage(page)
      const { items } = await p.getTextContent()
      let line: Line | null = null
      for (const it of items) {
        if (!("str" in it) || !it.str) continue
        const [a, b, , , x, y] = it.transform as number[]
        if (Math.abs(b) > Math.abs(a)) continue // sideways, such as a stamp in the margin
        const size = it.height || Math.abs(a)
        if (line && Math.abs(line.y - y) < Math.max(size, line.size) * 0.45 && x >= line.right - size) {
          const cell = line.cells.at(-1)!
          if (it.str.trim()) {
            if (x - cell.right > size * 1.2) line.cells.push({ text: it.str, x, right: x + it.width })
            else {
              cell.text += (x - cell.right > size * 0.15 && !/\s$/.test(cell.text) ? " " : "") + it.str
              cell.right = x + it.width
            }
          }
          if (x - line.right > size * 0.15 && !/\s$/.test(line.text) && !/^\s/.test(it.str)) line.text += " "
          line.text += it.str
          line.right = x + it.width
          if (it.str.trim()) line.size = Math.max(line.size, size)
        } else if (it.str.trim()) {
          lines.push((line = { text: it.str, x, y, right: x + it.width, size, page, cells: [{ text: it.str, x, right: x + it.width }] }))
        }
      }
      p.cleanup()
    }
    if (!lines.length) throw new Error(t("it has no text, only pictures, as in a scan"))
    return fromLines(lines, doc.numPages)
  } catch (e) {
    const name = (e as Error).name
    if (name === "PasswordException") throw new Error(t("it has a password"))
    if (name === "InvalidPDFException") throw new Error(t("it isn't a PDF, or it is damaged"))
    throw e
  } finally {
    await task.destroy()
  }
}

/** The table that starts here, if any: three rows or more with cells under each other. used is the number of lines it takes. */
function tableAt(lines: Line[], from: number): { rows: string[][]; used: number } | null {
  const { cells, page, size } = lines[from]
  if (cells.length < 2 || BULLET.test(cells[0].text) || /^\d{1,3}[.)]?$/.test(cells[0].text.trim())) return null
  const under = (a: Cell, b: Cell) => Math.min(Math.abs(a.x - b.x), Math.abs(a.right - b.right), Math.abs(a.x + a.right - b.x - b.right) / 2) < size
  const rows = [cells.map((c) => c.text)]
  let used = 1
  for (; lines[from + used]?.page === page; used++) {
    const l = lines[from + used]
    if (l.cells.length === cells.length && l.cells.every((c, i) => under(c, cells[i]))) {
      rows.push(l.cells.map((c) => c.text))
      continue
    }
    // The next line of a cell with several.
    const columns = l.cells.map((c) => cells.findIndex((head) => Math.abs(c.x - head.x) < size * 0.5))
    if (columns.includes(-1) || !columns.some((c) => c > 0) || lines[from + used - 1].y - l.y > size * 1.7) break
    columns.forEach((c, i) => (rows.at(-1)![c] += " " + l.cells[i].text))
  }
  return rows.length > 2 ? { rows, used } : null
}
const median = (all: number[]) => all.sort((a, b) => a - b)[(all.length - 1) >> 1] ?? 0
const BULLET = /^[•◦▪·‣●○■–]\s*/
export function fromLines(all: Line[], pages: number): string {
  let lines = all.map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim(), size: Math.round(l.size * 2) / 2 }))
  // Page headers, footers and numbers: the same text at the same height on most pages.
  const same = (l: Line) => `${l.text.replace(/\d+/g, "#")}@${Math.round(l.y / 3)}`
  if (pages > 2) {
    const seen = Map.groupBy(lines, same)
    lines = lines.filter((l) => new Set(seen.get(same(l))!.map((o) => o.page)).size <= pages / 2)
  }
  const letters = new Map<number, number>()
  for (const l of lines) letters.set(l.size, (letters.get(l.size) ?? 0) + l.text.length)
  const body = [...letters].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
  const large = [...letters.keys()].filter((s) => s > body * 1.12).sort((a, b) => b - a)
  const level = (l: Line) => (l.size > body * 1.12 && l.text.length < 200 ? Math.min(large.indexOf(l.size) + 1, 4) : 0)
  const plain = lines.filter((l) => l.size === body)
  const gaps = plain.slice(1).map((l, i) => plain[i].y - l.y).filter((g) => g > 0 && g < body * 3)
  const gap = median(gaps) || body * 1.3
  const width = Math.max(0, ...plain.map((l) => l.right))

  const out: { kind: string; text: string }[] = []
  const clean = (s: string) => s.replace(/<(?=[a-z/!?])/gi, "\\<").replace(/([*_`]|!(?=\[))/g, "\\$1")
  let last: Line | null = null
  let steps: number[] = [] // where the bullets of the open lists start, outermost first
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]
    const table = tableAt(lines, i)
    if (table) {
      const row = (cells: string[]) => `| ${cells.map((c) => clean(c.replace(/\s+/g, " ").trim()).replace(/\|/g, "\\|")).join(" | ")} |`
      out.push({ kind: "table", text: [row(table.rows[0]), `|${" --- |".repeat(l.cells.length)}`, ...table.rows.slice(1).map(row)].join("\n") })
      i += table.used - 1
      last = lines[i]
      continue
    }
    const h = level(l)
    const bullet = BULLET.test(l.text) || /^[-*]\s/.test(l.text)
    const number = /^\d{1,3}[.)]\s/.test(l.text)
    const kind = h ? "h" + h : bullet || number ? "item" : "p"
    let text = clean(l.text)
    if (bullet && !h) text = "- " + text.replace(BULLET, "").replace(/^(-|\\\*)\s/, "")
    if (kind === "item") {
      steps = steps.filter((x) => x < l.x + body * 0.5)
      if (!steps.length || l.x - steps.at(-1)! > body * 0.5) steps.push(l.x)
      text = "    ".repeat(steps.length - 1) + text
    } else if (kind !== "p") steps = []
    const prev = out.at(-1)
    const newPage = last?.page !== l.page
    const close = last && (newPage ? last.right > width * 0.85 && !/[.!?:]$/.test(last.text) : last.y - l.y > 0 && last.y - l.y < Math.max(gap, l.size * 1.15) * 1.3)
    const goesOn = prev && last && close && !bullet && !number && (h ? prev.kind === kind : prev.kind === "p" || prev.kind === "item") && (h || last.right > width * 0.7 || prev.kind === "item")
    if (goesOn) {
      if (/\p{Ll}-$/u.test(prev.text) && /^\p{Ll}/u.test(text)) prev.text = prev.text.slice(0, -1) + text // a word cut at the end of the line
      else prev.text += " " + text
    } else if (prev?.kind === "p" && kind === "p" && close && !newPage) prev.text += "  \n" + text // a short line, as in an address
    else out.push({ kind, text })
    last = l
  }
  return out.reduce((md, b, i) => md + (i ? (b.kind === "item" && out[i - 1].kind === "item" ? "\n" : "\n\n") : "") + (b.kind[0] === "h" ? "#".repeat(+b.kind[1]) + " " : "") + b.text, "") + "\n"
}
