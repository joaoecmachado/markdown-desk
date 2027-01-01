// Mermaid for ```mermaid blocks. It draws without the page, and the result is only ever shown as a picture: in an <img>,
// an SVG can't run scripts or load anything, also not from another computer. Loaded with the first diagram.
import type { Mermaid, MermaidConfig } from "mermaid"

export type Diagram = { light: string; dark: string; width: number; height: number } | { error: string }

const THEMES: Record<"light" | "dark", MermaidConfig["theme"]> = { light: "neutral", dark: "classic-dark" }
let mermaid: Promise<Mermaid> | undefined
const load = () =>
  (mermaid ??= import("mermaid").then(
    (m) => {
      m.default.initialize({ startOnLoad: false, securityLevel: "strict", imageLabels: false })
      return m.default
    },
    (e) => {
      mermaid = undefined // tried again at the next drawing
      throw e
    }
  ))

const url = (svg: string) => "data:image/svg+xml," + encodeURIComponent(svg)

/** Both themes, so that changing the theme or printing needs no new drawing. */
export async function diagram(code: string): Promise<Diagram> {
  const m = await load()
  try {
    const light = await m.render("light", code, { config: { theme: THEMES.light } })
    const dark = await m.render("dark", code, { config: { theme: THEMES.dark } })
    return { light: url(light.svg), dark: url(dark.svg), width: Math.ceil(light.width), height: Math.ceil(light.height) }
  } catch (e) {
    return { error: (e instanceof Error ? e.message : String(e)).split("\n")[0].trim() }
  }
}
