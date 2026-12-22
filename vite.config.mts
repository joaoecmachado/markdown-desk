import { fileURLToPath } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

// 'unsafe-inline' is for styles only: Radix, Sonner and CodeMirror set inline styles. Scripts stay 'self'.
const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https: http:",
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
].join("; ")

// Only in the build: the dev server needs inline scripts and a websocket for hot reload.
const csp: Plugin = {
  name: "csp",
  apply: "build",
  transformIndexHtml: () => [
    { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: CSP }, injectTo: "head-prepend" },
  ],
}

export default defineConfig({
  base: "./", // the built page is loaded from file://
  plugins: [react(), tailwindcss(), csp],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { license: { fileName: "licenses.md" }, outDir: "renderer", emptyOutDir: true, target: "chrome140", chunkSizeWarningLimit: 2500, assetsInlineLimit: 0 },
})
