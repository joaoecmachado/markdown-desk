// Draws every icon from the drawings in build/. The tile has its own drawings for 16 and 24 px, fitted to the pixels;
// Windows' icons without a tile use the one-ink mark, white on dark and black on light. Run `npm run icons` after changing them.
import { existsSync, readFileSync, writeFileSync } from "node:fs"
import { chromium } from "playwright-core"

const executablePath = process.env.CHROME_PATH || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined)
const browser = await chromium.launch({ executablePath, channel: executablePath ? undefined : "chrome" })
const page = await browser.newPage()
const src = (f) => "data:image/svg+xml;base64," + readFileSync(`build/${f}.svg`).toString("base64")

/** art: size of the drawing inside the picture. */
async function draw(file, width, height = width, art = Math.min(width, height), name = art === 16 || art === 24 ? `icon-${art}` : "icon") {
  await page.setViewportSize({ width, height })
  await page.setContent(`<body style="margin:0;height:100vh;display:grid;place-items:center"><img width="${art}" height="${art}" src="${src(name)}">`)
  await page.locator("img").evaluate((i) => i.decode())
  writeFileSync(file, await page.screenshot({ omitBackground: true }))
}

await draw("build/icon.png", 1024)
// The installed web app has one icon for light and dark taskbars. It has no tile, by the owner's choice.
for (const s of [16, 24, 32, 48, 192, 512]) await draw(`web/mark-${s}.png`, s, s, s, s < 32 ? `mark-${s}` : "mark")
await draw("web/app-icon-maskable-512.png", 512, 512, 512, "icon-maskable") // phones may crop this one to a circle

const appx = "build/appx/"
for (const s of [16, 24, 32, 48, 256])
  for (const [form, name] of [["", undefined], ["_altform-unplated", "mark-white"], ["_altform-lightunplated", "mark-black"]])
    await draw(`${appx}Square44x44Logo.targetsize-${s}${form}.png`, s, s, s, name)
for (const [scale, suffix] of [[1, ""], [2, ".scale-200"]]) {
  await draw(`${appx}Square44x44Logo${suffix}.png`, 44 * scale)
  await draw(`${appx}StoreLogo${suffix}.png`, 50 * scale)
  await draw(`${appx}Square150x150Logo${suffix}.png`, 150 * scale, 150 * scale, 86 * scale)
  await draw(`${appx}Wide310x150Logo${suffix}.png`, 310 * scale, 150 * scale, 86 * scale)
}
await browser.close()
