// Shiki for fenced code. It returns tokens, not HTML, so file content never becomes markup here.
import { createHighlighterCore, type HighlighterCore, type LanguageInput } from "shiki/core"
import { createJavaScriptRegexEngine } from "shiki/engine/javascript"

const LANGS: Record<string, () => Promise<unknown>> = {
  apache: () => import("shiki/langs/apache.mjs"),
  asm: () => import("shiki/langs/asm.mjs"),
  astro: () => import("shiki/langs/astro.mjs"),
  awk: () => import("shiki/langs/awk.mjs"),
  bash: () => import("shiki/langs/bash.mjs"),
  bat: () => import("shiki/langs/bat.mjs"),
  bicep: () => import("shiki/langs/bicep.mjs"),
  c: () => import("shiki/langs/c.mjs"),
  clojure: () => import("shiki/langs/clojure.mjs"),
  cmake: () => import("shiki/langs/cmake.mjs"),
  cpp: () => import("shiki/langs/cpp.mjs"),
  csharp: () => import("shiki/langs/csharp.mjs"),
  css: () => import("shiki/langs/css.mjs"),
  csv: () => import("shiki/langs/csv.mjs"),
  dart: () => import("shiki/langs/dart.mjs"),
  dax: () => import("shiki/langs/dax.mjs"),
  diff: () => import("shiki/langs/diff.mjs"),
  dockerfile: () => import("shiki/langs/dockerfile.mjs"),
  elixir: () => import("shiki/langs/elixir.mjs"),
  erlang: () => import("shiki/langs/erlang.mjs"),
  fsharp: () => import("shiki/langs/fsharp.mjs"),
  glsl: () => import("shiki/langs/glsl.mjs"),
  go: () => import("shiki/langs/go.mjs"),
  graphql: () => import("shiki/langs/graphql.mjs"),
  groovy: () => import("shiki/langs/groovy.mjs"),
  handlebars: () => import("shiki/langs/handlebars.mjs"),
  haskell: () => import("shiki/langs/haskell.mjs"),
  hcl: () => import("shiki/langs/hcl.mjs"),
  html: () => import("shiki/langs/html.mjs"),
  http: () => import("shiki/langs/http.mjs"),
  ini: () => import("shiki/langs/ini.mjs"),
  java: () => import("shiki/langs/java.mjs"),
  javascript: () => import("shiki/langs/javascript.mjs"),
  json: () => import("shiki/langs/json.mjs"),
  json5: () => import("shiki/langs/json5.mjs"),
  jsonc: () => import("shiki/langs/jsonc.mjs"),
  jsx: () => import("shiki/langs/jsx.mjs"),
  julia: () => import("shiki/langs/julia.mjs"),
  kotlin: () => import("shiki/langs/kotlin.mjs"),
  latex: () => import("shiki/langs/latex.mjs"),
  less: () => import("shiki/langs/less.mjs"),
  lua: () => import("shiki/langs/lua.mjs"),
  make: () => import("shiki/langs/make.mjs"),
  markdown: () => import("shiki/langs/markdown.mjs"),
  matlab: () => import("shiki/langs/matlab.mjs"),
  nginx: () => import("shiki/langs/nginx.mjs"),
  nix: () => import("shiki/langs/nix.mjs"),
  "objective-c": () => import("shiki/langs/objective-c.mjs"),
  ocaml: () => import("shiki/langs/ocaml.mjs"),
  perl: () => import("shiki/langs/perl.mjs"),
  php: () => import("shiki/langs/php.mjs"),
  powerquery: () => import("shiki/langs/powerquery.mjs"),
  powershell: () => import("shiki/langs/powershell.mjs"),
  prisma: () => import("shiki/langs/prisma.mjs"),
  proto: () => import("shiki/langs/proto.mjs"),
  python: () => import("shiki/langs/python.mjs"),
  r: () => import("shiki/langs/r.mjs"),
  razor: () => import("shiki/langs/razor.mjs"),
  regex: () => import("shiki/langs/regex.mjs"),
  ruby: () => import("shiki/langs/ruby.mjs"),
  rust: () => import("shiki/langs/rust.mjs"),
  sass: () => import("shiki/langs/sass.mjs"),
  scala: () => import("shiki/langs/scala.mjs"),
  scss: () => import("shiki/langs/scss.mjs"),
  solidity: () => import("shiki/langs/solidity.mjs"),
  sql: () => import("shiki/langs/sql.mjs"),
  svelte: () => import("shiki/langs/svelte.mjs"),
  swift: () => import("shiki/langs/swift.mjs"),
  terraform: () => import("shiki/langs/terraform.mjs"),
  toml: () => import("shiki/langs/toml.mjs"),
  tsx: () => import("shiki/langs/tsx.mjs"),
  typescript: () => import("shiki/langs/typescript.mjs"),
  vb: () => import("shiki/langs/vb.mjs"),
  viml: () => import("shiki/langs/viml.mjs"),
  vue: () => import("shiki/langs/vue.mjs"),
  xml: () => import("shiki/langs/xml.mjs"),
  yaml: () => import("shiki/langs/yaml.mjs"),
  zig: () => import("shiki/langs/zig.mjs"),
}
const ALIAS: Record<string, string> = {
  batch: "bat", "c#": "csharp", "c++": "cpp", cfg: "ini", cjs: "javascript", clj: "clojure", cmd: "bat", conf: "ini",
  console: "bash", cs: "csharp", docker: "dockerfile", erl: "erlang", ex: "elixir", exs: "elixir", fs: "fsharp",
  geojson: "json", gql: "graphql", gradle: "groovy", hbs: "handlebars", hs: "haskell", jl: "julia", js: "javascript",
  jsonl: "json", kt: "kotlin", makefile: "make", md: "markdown", mjs: "javascript", mk: "make", ml: "ocaml",
  objc: "objective-c", objectivec: "objective-c", patch: "diff", pl: "perl", protobuf: "proto", ps: "powershell",
  ps1: "powershell", py: "python", rb: "ruby", regexp: "regex", rs: "rust", sh: "bash", shell: "bash", shellscript: "bash",
  sol: "solidity", svg: "xml", tex: "latex", tf: "terraform", topojson: "json", ts: "typescript", vim: "viml", yml: "yaml",
  zsh: "bash",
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
