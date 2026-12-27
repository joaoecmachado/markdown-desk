import { execFileSync } from "node:child_process"
import { createHash } from "node:crypto"
import { readdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

// 'unsafe-inline' is for styles only: Radix, Sonner and CodeMirror set inline styles. Scripts stay 'self'.
const CSP = (web: boolean) => [
  ...(web ? ["manifest-src 'self'", "worker-src 'self'"] : []),
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  // Not 'self' on the desktop: there it means every file: address, also one on another computer.
  `img-src ${web ? "'self' " : ""}data: https: http:`,
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ")

// Only in the build: the dev server needs inline scripts and a websocket for hot reload.
const csp = (web: boolean): Plugin => ({
  name: "csp",
  apply: "build",
  transformIndexHtml: () => [
    { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP(web) }, injectTo: "head-prepend" },
  ],
})

const HOME = "https://joaoecmachado.github.io/markdown-desk/"
const DESCRIPTION = "A three-column Markdown editor for the files on your computer."

// The web version: `vite build --mode web`. Same page, with the browser bridge, a manifest and an offline copy.
const webApp: Plugin = {
  name: "web-app",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => ({
      html: html.replace("/src/main.tsx", "/src/web/main.ts"),
      tags: [
        { tag: "meta", attrs: { name: "viewport", content: "width=device-width, initial-scale=1" }, injectTo: "head" },
        { tag: "meta", attrs: { name: "description", content: DESCRIPTION }, injectTo: "head" },
        ...Object.entries({ title: "Markdown Desk", description: DESCRIPTION, type: "website", url: HOME, image: `${HOME}social-preview.png` }).map(
          ([name, content]) => ({ tag: "meta", attrs: { property: `og:${name}`, content }, injectTo: "head" as const })),
        { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" }, injectTo: "head" },
        { tag: "link", attrs: { rel: "manifest", href: "./manifest.webmanifest" }, injectTo: "head" },
        { tag: "link", attrs: { rel: "icon", href: "./favicon.svg", type: "image/svg+xml" }, injectTo: "head" },
      ],
    }),
  },
  generateBundle: {
    order: "post",
    handler(_options, bundle) {
      const notices = {
        "licenses/markdown-desk.txt": "LICENSE",
        "licenses/geist.txt": "node_modules/@fontsource-variable/geist/LICENSE",
        "licenses/geist-mono.txt": "node_modules/@fontsource-variable/geist-mono/LICENSE",
        "licenses/shadcn-ui.md": "src/components/ui/LICENSE.md",
      }
      for (const [fileName, from] of Object.entries(notices)) this.emitFile({ type: "asset", fileName, source: readFileSync(from) })
      const files = ["", ...Object.keys(bundle).filter((f) => /^assets\//.test(f)), ...readdirSync("web").filter((f) => f !== "social-preview.png")].sort() // the picture is for other sites' link previews
      const hash = createHash("sha256")
      for (const f of Object.values(bundle)) hash.update(f.fileName).update(f.type === "chunk" ? f.code : f.source)
      for (const f of readdirSync("web")) hash.update(readFileSync(`web/${f}`))
      const sw = readFileSync("src/web/sw.js", "utf8")
      hash.update(sw)
      const head = `const VERSION = "${hash.digest("hex").slice(0, 12)}"\nconst FILES = ${JSON.stringify(files)}\n`
      this.emitFile({ type: "asset", fileName: "sw.js", source: head + sw })
    },
  },
}

// The web version changes between releases, so it also carries the commit.
const version = (web: boolean) => {
  const v = JSON.parse(readFileSync("package.json", "utf8")).version as string
  if (!web) return v
  try {
    return `${v} web (${execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).slice(0, 7)})`
  } catch {
    return `${v} web`
  }
}

export default defineConfig(({ mode }) => {
  const web = mode === "web"
  return {
    base: "./", // loaded from file:// on the desktop and from a subfolder on the web
    publicDir: web ? "web" : false,
    plugins: [react(), tailwindcss(), csp(web), ...(web ? [webApp] : [])],
    define: { __APP_VERSION__: JSON.stringify(version(web)) },
    resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
    build: { license: { fileName: "licenses.md" }, outDir: web ? "dist-web" : "renderer", emptyOutDir: true, target: web ? "chrome122" : "chrome140", chunkSizeWarningLimit: 2500, assetsInlineLimit: 0 },
  }
})
