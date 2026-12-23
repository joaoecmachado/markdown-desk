// Draws every icon from build/icon.svg; 16 and 24 px have their own drawings, fitted to the pixels. Run `npm run icons` after changing them.
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { chromium } from "playwright-core"

const executablePath = process.env.CHROME_PATH || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined)
const browser = await chromium.launch({ executablePath, channel: executablePath ? undefined : "chrome" })
const page = await browser.newPage()
const src = (f) => "data:image/svg+xml;base64," + readFileSync(`build/${f}.svg`).toString("base64")

/** art: size of the logo inside the picture. */
async function draw(file, width, height = width, art = Math.min(width, height), background = "transparent") {
  await page.setViewportSize({ width, height })
  await page.setContent(`<body style="margin:0;height:100vh;display:grid;place-items:center;background:${background}"><img width="${art}" height="${art}" src="${src(art === 16 || art === 24 ? `icon-${art}` : "icon")}">`)
  await page.locator("img").evaluate((i) => i.decode())
  writeFileSync(file, await page.screenshot({ omitBackground: true }))
}

await draw("build/icon.png", 1024)
for (const s of [16, 24, 32, 48, 192, 512]) await draw(`web/logo2-${s}.png`, s)
await draw("web/logo2-maskable-512.png", 512, 512, 320, "#fff") // phones may crop this one to a circle

const appx = "build/appx/"
for (const s of [16, 24, 32, 48, 256])
  for (const form of ["", "_altform-unplated", "_altform-lightunplated"]) await draw(`${appx}Square44x44Logo.targetsize-${s}${form}.png`, s)
for (const [scale, suffix] of [[1, ""], [2, ".scale-200"]]) {
  await draw(`${appx}Square44x44Logo${suffix}.png`, 44 * scale)
  await draw(`${appx}StoreLogo${suffix}.png`, 50 * scale)
  await draw(`${appx}Square150x150Logo${suffix}.png`, 150 * scale, 150 * scale, 86 * scale)
  await draw(`${appx}Wide310x150Logo${suffix}.png`, 310 * scale, 150 * scale, 86 * scale)
}
await browser.close()
