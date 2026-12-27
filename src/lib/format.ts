// Bold, italic and links as plain text edits, so they can be tested without an editor.
export type Edit = { changes: { from: number; to: number; insert: string }[]; anchor: number; head: number }

const WORD = /[\p{L}\p{N}_'’-]/u
function wordAt(doc: string, pos: number) {
  let from = pos
  let to = pos
  while (from > 0 && WORD.test(doc[from - 1])) from--
  while (to < doc.length && WORD.test(doc[to])) to++
  return { from, to }
}
const stars = (doc: string, at: number, step: 1 | -1) => {
  let n = 0
  for (let i = step > 0 ? at : at - 1; doc[i] === "*"; i += step) n++
  return n
}
/** List, quote, task and heading marks at the start of a line stay outside the bold. */
const PREFIX = /^\s*(?:>\s*)*(?:(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?)?(?:#{1,6}\s+)?/

/** The text to mark in each line of the selection, without marks and spaces at its ends. */
function pieces(doc: string, from: number, to: number) {
  const out: { from: number; to: number }[] = []
  for (let start = from; start <= to; ) {
    const nl = doc.indexOf("\n", start)
    const lineEnd = nl < 0 ? doc.length : nl
    const lineStart = doc.lastIndexOf("\n", start - 1) + 1
    let a = Math.max(start, lineStart + PREFIX.exec(doc.slice(lineStart, lineEnd))![0].length)
    let b = Math.min(to, lineEnd)
    while (a < b && /\s/.test(doc[a])) a++
    while (b > a && /\s/.test(doc[b - 1])) b--
    while (b - a > 1 && doc[a] === "*") a++
    while (b - a > 1 && doc[b - 1] === "*") b--
    if (b > a) out.push({ from: a, to: b })
    start = lineEnd + 1
  }
  return out
}

/** size 2 is bold, 1 is italic. Marks the selection, or the word at the cursor, and takes the marks off again. */
export function toggleMark(doc: string, from: number, to: number, size: 1 | 2): Edit {
  const cursor = from === to
  const range = cursor ? wordAt(doc, from) : { from, to }
  let parts = pieces(doc, range.from, range.to)
  if (!parts.length) parts = [{ from, to: from }] // an empty place: write between the marks
  const has = (p: { from: number; to: number }) => {
    const n = Math.min(stars(doc, p.from, -1), stars(doc, p.to, 1))
    return size === 2 ? n >= 2 : n % 2 === 1
  }
  const off = parts.every(has)
  const mark = "*".repeat(size)
  const changes: Edit["changes"] = []
  for (const p of parts) {
    if (off) changes.push({ from: p.from - size, to: p.from, insert: "" }, { from: p.to, to: p.to + size, insert: "" })
    else if (!has(p)) changes.push({ from: p.from, to: p.from, insert: mark }, { from: p.to, to: p.to, insert: mark })
  }
  const first = parts[0].from
  const start = first + (off ? -size : has(parts[0]) ? 0 : size)
  if (cursor) return { changes, anchor: start + Math.max(0, from - first), head: start + Math.max(0, from - first) }
  const last = parts[parts.length - 1]
  const grown = changes.slice(0, -1).reduce((n, c) => n + c.insert.length - (c.to - c.from), 0)
  const lastChanged = off || !has(last)
  const total = changes.reduce((n, c) => n + c.insert.length - (c.to - c.from), 0)
  return { changes, anchor: start, head: last.to + (lastChanged ? grown : total) }
}

/** [text](|) for a selection or word, [|](address) when an address is selected. */
export function makeLink(doc: string, from: number, to: number): Edit {
  const r = from === to ? wordAt(doc, from) : { from, to }
  const text = doc.slice(r.from, r.to)
  const address = /^(https?:\/\/|mailto:|www\.)\S+$/i.test(text)
  const insert = address ? `[](${text})` : `[${text}]()`
  const at = r.from + (address || !text ? 1 : insert.length - 1)
  return { changes: [{ ...r, insert }], anchor: at, head: at }
}
