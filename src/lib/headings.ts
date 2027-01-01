import type { Token } from "marked"
import { markdown } from "@/lib/markdown"
import { splitFrontMatter } from "@/lib/text"

/** pos is the heading's place in the source. */
export type Heading = { level: number; text: string; pos: number }

const plain = (tokens: Token[]): string =>
  tokens.map((t) => ("tokens" in t && t.tokens?.length ? plain(t.tokens) : t.type === "html" ? "" : t.type === "br" ? " " : "text" in t ? t.text : "")).join("")

/** The document's headings in order, leaving out those inside lists and quotes. */
export function headings(text: string): Heading[] {
  const { body } = splitFrontMatter(text)
  const out: Heading[] = []
  let pos = text.length - body.length
  for (const t of markdown.lexer(body)) {
    if (t.type === "heading") out.push({ level: t.depth, text: plain(t.tokens ?? []).trim(), pos: pos + /^\n*/.exec(t.raw)![0].length })
    else if (t.type === "html")
      for (const m of t.raw.matchAll(/<h([1-6])\b[^>]*>([\s\S]*?)<\/h\1>/gi))
        out.push({ level: +m[1], text: (m[2].replace(/<[^>]*>/g, "").trim() || /\balt="([^"]*)"/i.exec(m[2])?.[1]) ?? "", pos: pos + m.index })
    pos += t.raw.length
  }
  return out
}
