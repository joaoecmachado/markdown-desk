// KaTeX for maths, loaded with its styles and fonts at the first formula.
let parts: Promise<{ katex: typeof import("katex").default; css: string }> | undefined

const FONTS = "/node_modules/katex/dist/fonts/"
const files = import.meta.glob<string>("/node_modules/katex/dist/fonts/*.woff2", { query: "?url", import: "default", eager: true })

async function load() {
  const [{ default: katex }, { default: css }] = await Promise.all([import("katex"), import("katex/dist/katex.min.css?raw")])
  // Fonts only count in the page itself, not in the preview's shadow root. Each is read when a formula needs it.
  const rules = /@font-face\s*\{([^}]*)\}/g
  for (const [, rule] of css.matchAll(rules)) {
    const value = (name: string) => new RegExp(`${name}:\\s*"?([^;"]+)`).exec(rule)![1]
    const file = files[FONTS + /([\w-]+\.woff2)/.exec(rule)![1]]
    const from = `url("${new URL(file, document.baseURI)}")`
    document.fonts.add(new FontFace(value("font-family"), from, { weight: value("font-weight"), style: value("font-style") }))
  }
  return { katex, css: css.replace(rules, "") }
}

/** HTML that still has to be sanitized, and the styles it needs. Rejects with KaTeX's reason when the formula is wrong. */
export async function math(tex: string, display: boolean): Promise<{ html: string; css: string }> {
  parts ??= load()
  const { katex, css } = await parts.catch((e) => {
    parts = undefined // tried again at the next drawing
    throw e
  })
  const html = katex.renderToString(tex, { displayMode: display, trust: false, maxSize: 50, strict: "ignore" })
  return { html: html.replace(/<annotation[\s\S]*?<\/annotation>/g, ""), css } // the source again, which would show once its tag is gone
}
