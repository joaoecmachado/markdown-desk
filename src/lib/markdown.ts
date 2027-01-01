// What GitHub adds to Markdown that marked doesn't know: maths and footnotes. Both come out as plain elements that hold
// the source text; src/preview.ts fills them in after the sanitizer.
import { Marked, type TokenizerAndRendererExtension, type Tokens } from "marked"

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

const mathBlock: TokenizerAndRendererExtension = {
  name: "mathBlock",
  level: "block",
  start: (src) => /^ {0,3}\$\$/m.exec(src)?.index,
  tokenizer(src) {
    const m = /^ {0,3}\$\$((?:(?!\n[ \t]*\n)[\s\S])+?)\$\$[ \t]*(?:\n|$)/.exec(src)
    return m && m[1].trim() ? { type: "mathBlock", raw: m[0], text: m[1].trim() } : undefined
  },
  renderer: (token) => `<div class="math">${escape(token.text)}</div>\n`,
}

// As on GitHub, an amount such as $5 is not maths: the closing $ follows no space and comes before no letter or digit.
const INLINE = /^(?:\$\$((?:(?!\n\s*\n)[^$])+?)\$\$|\$`([^`\n]+)`\$|\$(?![\s$])((?:\\[\s\S]|(?!\n\s*\n)[^\\$])*?[^\s\\$]|(?:\\[\s\S]|(?!\n\s*\n)[^\\$])*?\\\S)\$(?![\p{L}\p{N}$]))/u
const mathInline: TokenizerAndRendererExtension = {
  name: "mathInline",
  level: "inline",
  start(src) {
    const m = /(^|[^\p{L}\p{N}\\$])\$/u.exec(src)
    return m ? m.index + m[1].length : undefined
  },
  tokenizer(src) {
    const m = INLINE.exec(src)
    if (!m) return
    return { type: "mathInline", raw: m[0], text: (m[1] ?? m[2] ?? m[3]).trim(), display: m[1] != null }
  },
  renderer: (token) => `<span class="math${token.display ? " display" : ""}">${escape(token.text)}</span>`,
}

const NAME = String.raw`\[\^([^\]\s]+)\]`
const BLOCK = /^ {0,3}(?:#{1,6}\s|```|~~~|>|[-*+]\s|\d+[.)]\s|\[\^[^\]\s]+\]:)/ // starts something of its own
const footnote: TokenizerAndRendererExtension = {
  name: "footnote",
  level: "block",
  start: (src) => new RegExp(`^ {0,3}${NAME}:`, "m").exec(src)?.index,
  tokenizer(src) {
    const m = new RegExp(`^ {0,3}${NAME}:[ \\t]*`).exec(src)
    if (!m) return
    // The lines that go on with its text, and everything indented below it.
    const lines = src.slice(m[0].length).split("\n")
    let n = 1
    for (let blank = false, i = 1; i < lines.length; i++) {
      if (!lines[i].trim()) blank = true
      else if (/^(?: {2,}|\t)/.test(lines[i]) || (!blank && !BLOCK.test(lines[i]))) [n, blank] = [i + 1, false]
      else break
    }
    const text = lines.slice(0, n).join("\n")
    const raw = m[0] + text + (n < lines.length ? "\n" : "")
    const token = { type: "footnote", raw, name: m[1], tokens: [] } as Tokens.Generic
    this.lexer.blockTokens(text.replace(/\n(?: {1,4}|\t)/g, "\n"), token.tokens)
    return token
  },
  childTokens: ["tokens"],
  renderer(token) {
    return `<div data-footnote="${escape(token.name)}">${this.parser.parse(token.tokens ?? [])}</div>\n`
  },
}
const footnoteRef: TokenizerAndRendererExtension = {
  name: "footnoteRef",
  level: "inline",
  start: (src) => src.indexOf("[^"),
  tokenizer(src) {
    const m = new RegExp("^" + NAME).exec(src)
    return m ? { type: "footnoteRef", raw: m[0], name: m[1] } : undefined
  },
  renderer: (token) => `<sup data-footnote-ref="${escape(token.name)}"></sup>`,
}

export const markdown = new Marked({ gfm: true, async: false, extensions: [mathBlock, mathInline, footnote, footnoteRef] })
