// Drives the built app through the acceptance list in CLAUDE.md. Run `npm run build` first.
// On Linux without a display: xvfb-run -a npm run test:smoke
import assert from "node:assert/strict"
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { _electron } from "playwright-core"

const root = realpathSync.native(mkdtempSync(join(tmpdir(), "mdd-")))
const dir = join(root, "notes")
const profile = join(root, "profile")
const file = (n) => join(dir, n)
const disk = (n) => readFileSync(file(n), "utf8")
mkdirSync(join(dir, "sub"), { recursive: true })
writeFileSync(file("a.md"), "---\ntitle: Test\n---\n# Hello\r\n\r\n- [x] done\r\n- [ ] todo\r\n\r\n| A | B |\r\n| - | - |\r\n| 1 | 2 |\r\n\r\n```js\r\nconst x = 1\r\n```\r\n\r\n[to b](b.md#part-two) [web](https://example.com/)\r\n\r\n![dot](dot.png)\r\n\r\n<img src=x onerror=\"window.pwned=1\"><script>window.pwned=1</script><style>body{display:none}</style><iframe src=\"https://example.com\"></iframe>\r\n".replace(/([^\r])\n/g, "$1\r\n"))
writeFileSync(file("b.md"), `# B\n\n${"text\n\n".repeat(80)}## Part two\n\n${"more\n\n".repeat(80)}`)
writeFileSync(file("latin.md"), Buffer.from([0x23, 0x20, 0xe9, 0x0a]))
writeFileSync(file("skip.txt"), "no")
writeFileSync(join(dir, "sub", "c.md"), "# C\n")
writeFileSync(file("dot.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64"))

let app, page
const errors = []
// DOMPurify parses the hostile sample in an inert document that inherits our CSP, which reports the blocked onerror.
const expected = /^Executing inline event handler violates/
async function launch(...args) {
  app = await _electron.launch({ args: [...(process.platform === "linux" ? ["--no-sandbox"] : []), `--user-data-dir=${profile}`, ".", ...args], colorScheme: null, timeout: 30_000 })
  page = await app.firstWindow()
  page.setDefaultTimeout(5000)
  page.on("console", (m) => m.type() === "error" && !expected.test(m.text()) && errors.push(m.text()))
  page.on("pageerror", (e) => errors.push(String(e)))
  await page.getByRole("banner").waitFor()
}
const menu = (id) => app.evaluate(({ Menu }, id) => Menu.getApplicationMenu().getMenuItemById(id).click(), id)
const until = async (what, fn) => {
  let last
  for (const end = Date.now() + 5000; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
    try { if ((last = await fn())) return last } catch (e) { last = e }
  }
  throw new Error(`Timed out: ${what} (last: ${last})`)
}
const step = async (name, fn) => {
  try { await fn(); console.log("ok   " + name) }
  catch (e) {
    console.log("FAIL " + name)
    if (process.env.SMOKE_SHOT) await page.screenshot({ path: process.env.SMOKE_SHOT }).catch(() => {})
    throw e
  }
}
const content = () => page.locator(".cm-content")
const row = (name) => page.getByRole("button", { name, exact: true })
const title = (t) => until(`title ${t}`, async () => (await page.title()) === t)
const focusWindow = () => page.evaluate(() => window.dispatchEvent(new Event("focus")))
const width = (id) => page.locator(`[data-slot=resizable-panel]#${id}, #${id}[data-panel]`).first().evaluate((e) => e.getBoundingClientRect().width)
const near = (a, b, tolerance = 4) => assert.ok(Math.abs(a - b) <= tolerance, `${a} is not near ${b}`)

let failed = false
try {
  await launch(file("a.md"))
  await step("opens a path from the command line", async () => {
    await title("a.md - Markdown Desk")
    await row("b.md").waitFor()
    assert.equal(await page.getByText("skip.txt").count(), 0)
  })
  await step("the page is isolated", async () => {
    assert.deepEqual(await page.evaluate(() => [typeof require, typeof process]), ["undefined", "undefined"])
    const prefs = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences())
    assert.ok(prefs.contextIsolation && prefs.sandbox && !prefs.nodeIntegration)
  })
  await step("preview renders and is sanitized", async () => {
    const md = page.locator("article")
    await md.locator("h1#hello").waitFor()
    assert.match(await md.locator("pre.front").innerText(), /title: Test/)
    assert.equal(await md.locator("li.task input[disabled]").count(), 2)
    assert.equal(await md.locator("table td").count(), 2)
    await md.locator("pre code span").first().waitFor()
    await until("local image", async () => (await md.locator("img[alt=dot]").getAttribute("src"))?.startsWith("data:image/png"))
    assert.equal(await md.locator("script, style, iframe, [onerror]").count(), 0)
    assert.equal(await page.evaluate(() => window.pwned), undefined)
  })
  await step("edits show as unsaved, and saving keeps CRLF", async () => {
    await content().click()
    await page.keyboard.press("Control+End")
    await page.keyboard.type("- one")
    await page.keyboard.press("Enter")
    await page.keyboard.type("two")
    await title("● a.md - Markdown Desk")
    await page.locator("article li", { hasText: "two" }).waitFor()
    await menu("save")
    await title("a.md - Markdown Desk")
    assert.ok(disk("a.md").endsWith("- one\r\n- two"), JSON.stringify(disk("a.md").slice(-30)))
    assert.ok(!/[^\r]\n/.test(disk("a.md")))
  })
  await step("Tab and Shift+Tab indent", async () => {
    await page.keyboard.press("Home")
    await page.keyboard.press("Tab")
    await title("● a.md - Markdown Desk")
    await page.keyboard.press("Shift+Tab")
    await title("a.md - Markdown Desk")
  })
  await step("drafts and undo survive switching files", async () => {
    await page.keyboard.type("draft ")
    await row("b.md").click()
    await title("b.md - Markdown Desk")
    await page.getByRole("button", { name: "a.md Unsaved changes" }).click()
    await title("● a.md - Markdown Desk")
    await content().focus()
    await page.keyboard.press("Control+z")
    await title("a.md - Markdown Desk")
  })
  await step("links open files here, at the heading, and web links outside", async () => {
    await app.evaluate(({ shell }) => { global.opened = []; shell.openExternal = async (u) => { global.opened.push(u) } })
    await page.locator("article a", { hasText: "web" }).click()
    await until("external link", async () => (await app.evaluate(() => global.opened))[0] === "https://example.com/")
    // In a small window the source is scrolled down here; resetting it must not pull the preview off the heading.
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(900, 480))
    await until("small window", () => page.evaluate(() => innerHeight < 500))
    await page.locator(".cm-scroller").evaluate((e) => (e.scrollTop = e.scrollHeight))
    await page.waitForTimeout(300)
    await page.locator("article a", { hasText: "to b" }).click()
    await title("b.md - Markdown Desk")
    await until("heading in view", async () => (await page.getByLabel("Preview", { exact: true }).evaluate((e) => e.scrollTop)) > 500)
    await page.waitForTimeout(300)
    assert.ok((await page.getByLabel("Preview", { exact: true }).evaluate((e) => e.scrollTop)) > 500, "the preview stays at the heading")
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1280, 800))
  })
  await step("scrolling is synced both ways", async () => {
    await page.waitForTimeout(300)
    const src = page.locator(".cm-scroller")
    const pre = page.getByLabel("Preview", { exact: true })
    await src.evaluate((e) => (e.scrollTop = 0))
    await until("preview follows", async () => (await pre.evaluate((e) => e.scrollTop)) < 5)
    await page.waitForTimeout(300)
    await pre.evaluate((e) => (e.scrollTop = e.scrollHeight))
    await until("source follows", async () => (await src.evaluate((e) => e.scrollTop)) > 500)
  })
  await step("external changes reload a clean file and warn about a dirty one", async () => {
    writeFileSync(file("b.md"), "# Changed\n")
    await focusWindow()
    await page.locator("article h1", { hasText: "Changed" }).waitFor()
    await content().click()
    await page.keyboard.type("mine ")
    await title("● b.md - Markdown Desk")
    await new Promise((r) => setTimeout(r, 20))
    writeFileSync(file("b.md"), "# Theirs\n")
    await menu("save")
    await page.getByText("b.md changed on disk").waitFor()
    assert.equal(disk("b.md"), "# Theirs\n", "an outside change must not be overwritten without a warning")
    await page.getByRole("button", { name: "Reload from disk" }).click()
    await page.locator("article h1", { hasText: "Theirs" }).waitFor()
    await title("b.md - Markdown Desk")
  })
  await step("a non-UTF-8 file is refused and untouched", async () => {
    await row("latin.md").click()
    await page.getByText(/isn't UTF-8/).waitFor()
    await title("b.md - Markdown Desk")
  })
  const focused = () => until("editor focus", () => page.evaluate(() => !!document.activeElement?.closest(".cm-content")))
  await step("a blank file asks for a place when it is saved", async () => {
    await page.getByRole("button", { name: "New blank file" }).click()
    await title("Untitled.md - Markdown Desk")
    await focused()
    await page.keyboard.type("blank")
    await title("● Untitled.md - Markdown Desk")
    await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }) }, file("blank"))
    await menu("save")
    await title("blank.md - Markdown Desk")
    assert.equal(disk("blank.md"), "blank")
    await page.getByRole("button", { name: "New blank file" }).click()
    await title("Untitled.md - Markdown Desk")
    await focused()
    await page.keyboard.type("again")
    await title("● Untitled.md - Markdown Desk")
    await menu("save") // the dialog never asked about blank.md
    await page.getByText(/already exists/).waitFor()
    assert.equal(disk("blank.md"), "blank")
    await page.keyboard.press("Control+a")
    await page.keyboard.press("Delete")
    await page.getByRole("button", { name: "blank.md", exact: true }).click()
    await title("blank.md - Markdown Desk")
  })
  await step("new file: adds .md, refuses duplicates and bad names", async () => {
    await menu("new-file")
    const name = page.getByLabel("File name")
    await name.fill("a?b")
    await page.keyboard.press("Enter")
    await page.getByText(/can't contain/).waitFor()
    await name.fill("a")
    await page.keyboard.press("Enter")
    await page.getByText("a.md already exists in this folder.").waitFor()
    await name.fill("fresh")
    await page.keyboard.press("Enter")
    await title("fresh.md - Markdown Desk")
    assert.equal(disk("fresh.md"), "# fresh\n")
  })
  await step("filter, subfolder, parent folder and typed path", async () => {
    await page.getByLabel("Filter files").fill("fre")
    await until("filtered", async () => (await page.getByRole("list", { name: "Markdown files" }).getByRole("button").count()) === 1)
    await page.getByLabel("Filter files").fill("")
    await row("sub").click()
    await row("c.md").click()
    await title("c.md - Markdown Desk")
    await page.getByRole("button", { name: "Parent folder" }).click()
    await row("a.md").waitFor()
    await page.getByRole("button", { name: "Type a path" }).click()
    await page.getByRole("textbox", { name: "Folder path" }).fill(join(dir, "sub"))
    await page.getByRole("button", { name: "Go" }).click()
    await row("c.md").waitFor()
  })
  await step("open folder and open file dialogs", async () => {
    await app.evaluate(({ dialog }, d) => { dialog.showOpenDialog = async (_w, o) => ({ canceled: false, filePaths: [o.properties.includes("openFile") ? d.f : d.d] }) }, { d: dir, f: file("a.md") })
    await menu("open-folder")
    await row("b.md").waitFor()
    await menu("open-file")
    await title("a.md - Markdown Desk")
  })
  await step("quick open", async () => {
    await menu("quick-open")
    await page.getByPlaceholder("Open a file in this folder").fill("frsh")
    await page.keyboard.press("Enter")
    await title("fresh.md - Markdown Desk")
  })
  await step("a second launch hands its path over", async () => {
    await app.evaluate(({ app }, p) => app.emit("second-instance", {}, ["electron", "--flag", p], "/"), file("b.md"))
    await title("b.md - Markdown Desk")
  })
  await step("columns: keyboard resize, double-click reset, one stays open", async () => {
    near(await width("files"), 250)
    const split = page.getByRole("separator", { name: "Resize the files column" })
    await split.focus()
    await page.keyboard.press("ArrowRight")
    await until("wider", async () => (await width("files")) > 260)
    await split.dblclick()
    await until("reset", async () => Math.abs((await width("files")) - 250) < 4)
    const box = await split.boundingBox()
    await page.mouse.move(box.x, 300)
    await page.mouse.down()
    await page.mouse.move(box.x + 60, 300, { steps: 4 })
    await page.mouse.up()
    await until("files width kept", async () => Math.abs((await width("files")) - 310) < 6)
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1000, 700))
    await until("window resized", () => page.evaluate(() => innerWidth < 1100))
    await until("same width after a window resize", async () => Math.abs((await width("files")) - 310) < 6)
    await menu("toggle-source")
    await until("source hidden", async () => (await content().count()) === 0)
    await until("files width kept", async () => Math.abs((await width("files")) - 310) < 6)
    await menu("toggle-files")
    await menu("toggle-preview")
    await page.getByText("At least one column stays open.").waitFor()
    await menu("toggle-source")
    await menu("toggle-files")
    await content().waitFor()
    await until("files width kept", async () => Math.abs((await width("files")) - 310) < 6)
  })
  await step("wrap and theme", async () => {
    await menu("toggle-wrap")
    await until("no wrap", async () => !(await content().getAttribute("class")).includes("cm-lineWrapping"))
    for (const [name, dark] of [["Dark", true], ["Light", false]]) {
      await page.getByRole("button", { name: "Theme" }).click()
      await page.getByRole("menuitemradio", { name }).click()
      await until(name, () => page.evaluate((d) => matchMedia("(prefers-color-scheme: dark)").matches === d, dark))
    }
  })
  await step("save all, and the prompt before closing", async () => {
    await content().click()
    await page.keyboard.type("x")
    await row("fresh.md").click()
    await title("fresh.md - Markdown Desk")
    await content().click()
    await page.keyboard.type("y")
    await page.getByText("2 unsaved").waitFor()
    await menu("save-all")
    await until("all saved", () => page.evaluate(() => !document.title.startsWith("●")))
    assert.ok(disk("b.md").includes("x") && disk("fresh.md").includes("y"))
    await page.keyboard.type("z")
    await title("● fresh.md - Markdown Desk")
    const answer = (n) => app.evaluate(({ dialog }, n) => { global.asked = 0; dialog.showMessageBox = async () => { global.asked++; return { response: n } } }, n)
    const close = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close())
    await answer(2)
    await close()
    await until("asked", () => app.evaluate(() => global.asked === 1))
    assert.equal(await page.title(), "● fresh.md - Markdown Desk")
    await answer(0)
    const gone = app.waitForEvent("close")
    await close().catch(() => {})
    await gone
    assert.ok(disk("fresh.md").includes("z"))
  })
  await launch()
  await step("the last folder, file, widths, wrap and theme come back", async () => {
    await title("fresh.md - Markdown Desk")
    await until("files width kept", async () => Math.abs((await width("files")) - 310) < 6)
    assert.ok(!(await content().getAttribute("class")).includes("cm-lineWrapping"))
    assert.equal(await page.evaluate(() => window.mdDesk.getTheme()), "light")
  })
  await step("no errors in the console", async () => assert.deepEqual(errors, []))
} catch (e) {
  failed = true
  console.error(e)
  console.error("Console errors:", errors)
} finally {
  await app?.evaluate(({ app }) => app.exit(0)).catch(() => {})
  // Windows can hold profile files for a moment after exit; a leftover temp folder is no failure.
  try { rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }) } catch (e) { console.warn(e.message) }
}
process.exit(failed ? 1 : 0)
