// Shiki for fenced code. It returns tokens, not HTML, so file content never becomes markup here.
import { createHighlighterCore, type HighlighterCore, type LanguageInput } from "shiki/core"
import { createJavaScriptRegexEngine } from "shiki/engine/javascript"

const LANGS: Record<string, () => Promise<unknown>> = {
  bash: () => import("shiki/langs/bash.mjs"),
  c: () => import("shiki/langs/c.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"),
  csharp: () => import("shiki/langs/csharp.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  diff: () => import("shiki/langs/diff.mjs"),
  dockerfile: () => import("shiki/langs/dockerfile.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  ini: () => import("shiki/langs/ini.mjs"),
  java: () => import("shiki/langs/java.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  jsonc: () => import("shiki/langs/jsonc.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  kotlin: () => import("shiki/langs/kotlin.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  php: () => import("shiki/langs/php.mjs"),
  powershell: () => import("shiki/langs/powershell.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  ruby: () => import("shiki/langs/ruby.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  swift: () => import("shiki/langs/swift.mjs"),
  toml: () => import("shiki/langs/toml.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  xml: () => import("shiki/langs/xml.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
}
const ALIAS: Record<string, string> = {
  "c#": "csharp", "c++": "cpp", cjs: "javascript", cs: "csharp", docker: "dockerfile", js: "javascript", kt: "kotlin",
  md: "markdown", mjs: "javascript", ps: "powershell", ps1: "powershell", py: "python", rb: "ruby", rs: "rust",
  sh: "bash", shell: "bash", shellscript: "bash", ts: "typescript", yml: "yaml", zsh: "bash",
}
const MAX = 50_000 // longer blocks stay plain, to keep typing smooth

let core: Promise<HighlighterCore> | undefined
export type Token = { content: string; light?: string; dark?: string }

export async function highlight(code: string, name: string): Promise<Token[][] | null> {
  const lang = ALIAS[name.toLowerCase()] ?? name.toLowerCase()
  if (!Object.hasOwn(LANGS, lang) || code.length > MAX) return null
  core ??= createHighlighterCore({
    themes: [import("shiki/themes/github-light.mjs"), import("shiki/themes/github-dark.mjs")],
    langs: [],
    engine: createJavaScriptRegexEngine({ forgiving: true }),
  })
  const shiki = await core
  if (!shiki.getLoadedLanguages().includes(lang)) await shiki.loadLanguage(LANGS[lang] as LanguageInput)
  return shiki
    .codeToTokensWithThemes(code, { lang, themes: { light: "github-light", dark: "github-dark" } })
    .map((line) => line.map((tk) => ({ content: tk.content, light: tk.variants.light?.color, dark: tk.variants.dark?.color })))
}
