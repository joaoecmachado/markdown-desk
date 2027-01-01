// Drives the built app through the acceptance list in CLAUDE.md. Run `npm run build` first.
// On Linux without a display: xvfb-run -a npm run test:smoke
import assert from "node:assert/strict"
import { cpSync, existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs"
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
// The sample with network paths is meant to be stopped by the CSP too.
const expected = /^Executing inline event handler violates|^Loading the image 'file:\/\/attacker\.invalid/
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
  await step("the top bar is the title bar, with the menus behind a button", async () => {
    if (process.platform === "darwin") return
    const setSize = (w) => app.evaluate(({ BrowserWindow }, w) => BrowserWindow.getAllWindows()[0].setSize(w, 700), w)
    for (const [w, rows] of [[1280, 1], [900, 1], [760, 1], [660, 2]]) {
      await setSize(w)
      await until(`${rows} row(s) at ${w}`, async () => {
        const [inner, bar] = await page.evaluate(() => [innerWidth, document.querySelector("header").offsetHeight])
        if (Math.abs(inner - w) < 40 && bar > 70 === (rows === 2)) return true
        throw new Error(`the page is ${inner} wide and the bar ${bar} high`)
      })
      const covered = await page.evaluate(() => {
        const own = document.querySelector('[data-slot="window-buttons"]'), box = own.getBoundingClientRect()
        if (box.right > innerWidth || own.querySelectorAll("button").length !== 3) return ["the window buttons are not all shown"]
        return [...document.querySelectorAll("header button")].filter((b) => {
          const r = b.getBoundingClientRect()
          return !own.contains(b) && r.width && r.right > box.left && r.top < box.bottom
        }).map((b) => b.textContent || b.ariaLabel)
      })
      assert.deepEqual(covered, [], `under the window buttons at ${w}`)
    }
    await setSize(1280)
    // Without a window manager, as in the tests on Linux, windows can't be minimised or maximised, so the calls are recorded.
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0]
      global.asked = []
      global.big = false
      w.isMaximized = () => global.big
      w.minimize = () => global.asked.push("minimize")
      w.maximize = () => { global.asked.push("maximize"); global.big = true; w.emit("maximize") }
      w.unmaximize = () => { global.asked.push("unmaximize"); global.big = false; w.emit("unmaximize") }
    })
    for (const name of ["Minimise", "Maximise", "Restore"]) await page.getByRole("button", { name, exact: true }).click()
    await page.getByRole("button", { name: "Maximise", exact: true }).waitFor()
    assert.deepEqual(await app.evaluate(() => global.asked), ["minimize", "maximize", "unmaximize"])
    await app.evaluate(({ BrowserWindow }) => { const w = BrowserWindow.getAllWindows()[0]; for (const k of ["isMaximized", "minimize", "maximize", "unmaximize"]) delete w[k] })
    const choose = async (menu, entry) => {
      await page.getByRole("menuitem", { name: menu, exact: true }).click()
      await page.getByRole("menuitem", { name: entry }).click()
      await page.getByRole("menu").first().waitFor({ state: "detached" })
    }
    await page.getByRole("button", { name: "Menu", exact: true }).click()
    assert.deepEqual(await page.getByRole("menuitem").allInnerTexts(), ["File", "Edit", "View", "Help"])
    await choose("File", /^Quick Open… Ctrl\+P$/)
    await page.getByRole("dialog").waitFor()
    await page.keyboard.press("Escape")
    await page.getByRole("dialog").waitFor({ state: "detached" })
    // Edit entries work on the text that had the focus before the menu opened.
    await content().click()
    await page.keyboard.press("Control+End")
    await page.keyboard.type("typed")
    await title("● a.md - Markdown Desk")
    await page.keyboard.press("F10")
    await page.getByRole("menuitem", { name: "Edit", exact: true }).hover()
    await page.getByRole("menuitem", { name: /^Redo Ctrl\+(Shift\+Z|Y)$/ }).waitFor()
    await choose("Edit", /^Undo/)
    await title("a.md - Markdown Desk")
    assert.ok(await content().evaluate((e) => e === document.activeElement), "the focus is back in the source")
    await page.evaluate(() => window.mdDesk.setTheme("dark"))
    await page.getByRole("button", { name: "Menu", exact: true }).click()
    await until("dark menu", () => page.getByRole("menu").evaluate((e) => {
      const x = document.createElement("canvas").getContext("2d")
      x.fillStyle = getComputedStyle(e).backgroundColor
      x.fillRect(0, 0, 1, 1)
      return x.getImageData(0, 0, 1, 1).data[0] < 60
    }))
    await page.keyboard.press("Escape")
    await page.evaluate(() => window.mdDesk.setTheme("system"))
    // Shortcuts belong to the menus and must work without a menu bar.
    await app.evaluate(({ BrowserWindow }) => {
      const w = BrowserWindow.getAllWindows()[0]
      w.focus()
      for (const type of ["keyDown", "keyUp"]) w.webContents.sendInputEvent({ type, keyCode: "P", modifiers: ["control"] })
    })
    await page.getByRole("dialog").waitFor()
    await page.keyboard.press("Escape")
    await page.getByRole("dialog").waitFor({ state: "detached" })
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
    await menu("report-bug")
    await until("bug form", async () => /\/issues\/new\?template=bug\.yml&version=\d+\.\d+\.\d+&/.test((await app.evaluate(() => global.opened))[1] ?? ""))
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
  await step("Close folder goes home, and a file opens its folder again", async () => {
    await menu("close-folder")
    await page.getByText("Open a folder to start").waitFor()
    await title("Markdown Desk")
    const recent = page.getByRole("region", { name: "Recent files" })
    await recent.getByRole("button", { name: "blank.md notes" }).click()
    await title("blank.md - Markdown Desk")
    await row("a.md").waitFor()
    writeFileSync(file("gone.md"), "x")
    await focusWindow()
    await row("gone.md").click()
    await title("gone.md - Markdown Desk")
    rmSync(file("gone.md"))
    await menu("close-folder")
    await recent.getByRole("button", { name: "gone.md notes" }).click()
    await page.getByText(/Can't open .*gone\.md: it no longer exists/).waitFor()
    await until("off the list", async () => (await recent.getByRole("button", { name: /^gone/ }).count()) === 0)
    await app.evaluate(({ dialog }, f) => { dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [f] }) }, file("blank.md"))
    await menu("open-file")
    await title("blank.md - Markdown Desk")
    await page.getByRole("button", { name: "a.md", exact: true }).waitFor()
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
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1050, 700))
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
      await page.getByRole("button", { name: "Settings" }).click()
      await page.getByRole("menuitemradio", { name }).click()
      await until(name, () => page.evaluate((d) => matchMedia("(prefers-color-scheme: dark)").matches === d, dark))
    }
  })
  await step("Mermaid blocks are drawn in both themes, and a broken one stays as code", async () => {
    writeFileSync(file("d.md"), "# D\n\n```mermaid\nflowchart TD\n  A[Start] --> B{Ready?}\n  B -->|Yes| C[Go]\n```\n\n```mermaid\nsequenceDiagram\n  Ann->>Bob: Hello\n```\n\n```mermaid\nflowchart TD\n  Oops -->\n```\n")
    await focusWindow()
    await row("d.md").click()
    await title("d.md - Markdown Desk")
    const shown = () => page.locator("article .diagram img").evaluateAll((all) => all.filter((i) => getComputedStyle(i).display !== "none").map((i) => (i.naturalWidth > 0 && i.clientHeight > 40 ? i.className : "broken")))
    for (const [name, theme] of [["Dark", "dark"], ["Light", "light"]]) {
      await page.getByRole("button", { name: "Settings" }).click()
      await page.getByRole("menuitemradio", { name }).click()
      await until(name, async () => (await shown()).join() === `${theme},${theme}`)
      await page.getByRole("menu").waitFor({ state: "detached" })
    }
    assert.match(await page.locator("article p.problem").innerText(), /^Diagram not drawn: Error at line 2/)
    assert.match(await page.locator("article pre").innerText(), /Oops/)
  })
  await step("alerts, footnotes, maths, emoji and links to other things work", async () => {
    mkdirSync(file("linked"), { recursive: true })
    writeFileSync(file("linked/in.md"), "# In\n")
    writeFileSync(file("r.pdf"), "x")
    writeFileSync(file("extras.md"), `# Extras :tada:\n\nMass $E = mc^2$, $5 or $10, \`:tada:\`.[^a] Wrong $\\frac{a$.[^none]\n\n$$\\htmlStyle{position:fixed}{x}$$\n\n> [!WARNING]\n> Careful.\n\n~~~lua\nlocal x = 1\n~~~\n\n[pdf](r.pdf) [folder](linked/) [other](d) [spot](#here) [top](#extras-)\n\n<a name="here"></a>Here.\n\n[^a]: The note.\n`)
    await focusWindow()
    await row("extras.md").click()
    await title("extras.md - Markdown Desk")
    const view = page.locator("article")
    await view.locator(".katex-html").first().waitFor()
    assert.equal(await view.locator("h1").innerText(), "Extras 🎉")
    assert.match(await view.locator("p").first().innerText(), /\$5 or \$10, :tada:\.1 Wrong \$\\frac\{a\$\.\[\^none\]$/)
    assert.equal(await view.locator("[style*=fixed]").count(), 0)
    await until("maths font", () => page.evaluate(() => [...document.fonts].some((f) => /KaTeX_Main/.test(f.family) && f.status === "loaded")))
    assert.equal(await view.locator("blockquote.alert.warning").innerText(), "Warning\n\nCareful.")
    await view.locator("pre code span").first().waitFor()
    assert.match(await view.locator(".footnotes").innerText(), /The note\. ↩/)
    await view.locator("sup a").click()
    await view.locator("a.back").click()
    await view.getByRole("link", { name: "pdf" }).click()
    await page.getByText("r.pdf is not a Markdown file").waitFor()
    await view.getByRole("link", { name: "folder" }).click()
    await row("in.md").waitFor()
    await view.getByRole("link", { name: "other" }).click()
    await title("d.md - Markdown Desk")
  })
  await step("a document can't make the app open files on another computer", async () => {
    cpSync("tests/files/Network paths.md", file("Network paths.md"))
    await app.evaluate(({ session }) => {
      global.outside = []
      const note = (s) => { if (/attacker/i.test(s)) global.outside.push(String(s)) }
      const fsp = process.getBuiltinModule("node:fs/promises")
      for (const name of ["stat", "readFile", "readdir", "realpath"]) { const real = fsp[name]; fsp[name] = (p, ...rest) => (note(p), real(p, ...rest)) }
      session.defaultSession.webRequest.onErrorOccurred((r) => note(r.url)) // a request that got as far as the main process
    })
    await focusWindow()
    await row("Network paths.md").click()
    await title("Network paths.md - Markdown Desk")
    await page.locator("article table").waitFor()
    await page.locator("article .diagram").waitFor()
    if (process.platform === "win32") {
      for (const a of await page.locator("article a").all()) {
        await a.click()
        await page.getByText(`Can't open ${await a.innerText()}: it is on another network share`).waitFor()
      }
      await until("images refused", async () => (await page.locator("article img:not(.diagram img)").evaluateAll((all) => all.every((i) => /another network share/.test(i.alt)))))
    }
    await page.waitForTimeout(500)
    const seen = await app.evaluate(() => global.outside)
    assert.deepEqual(process.platform === "win32" ? seen : seen.filter((s) => s.startsWith("file:")), [])
    // Without the page's own rule, the main process still refuses.
    assert.equal(await page.evaluate(() => window.mdDesk.fs.writeFile("/x/run.bat", "x").then(() => "", (e) => e.message)), "EINVAL: not a Markdown file")
  })
  await step("a Word file is converted and saved beside the original, with its picture", async () => {
    cpSync("tests/files/Bird report.docx", file("Bird report.docx"))
    await app.evaluate(({ dialog }) => {
      dialog.showSaveDialog = async (_win, o) => { global.offered = o.defaultPath; return { canceled: false, filePath: o.defaultPath } }
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [global.next] })
    })
    await app.evaluate((_e, p) => { global.next = p }, file("Bird report.docx"))
    await menu("open-file")
    await title("● Bird report.md - Markdown Desk")
    await menu("save")
    await title("Bird report.md - Markdown Desk")
    assert.equal(await app.evaluate(() => global.offered), file("Bird report.md"))
    assert.match(disk("Bird report.md"), /\| Robin \| 3/)
    assert.ok(existsSync(file("Bird report-image-1.png")))
  })
  await step("the language changes the menus and the page", async () => {
    const label = () => app.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById("save").label)
    await menu("language-fr")
    await page.getByRole("button", { name: "Enregistrer", exact: true }).waitFor()
    await until("menu", async () => (await label()) === "Enregistrer")
    assert.equal(await app.evaluate(({ Menu }) => Menu.getApplicationMenu().getMenuItemById("language-fr").checked), true)
    await page.reload()
    await page.getByRole("button", { name: "Enregistrer", exact: true }).waitFor()
    await menu("language-en")
    await page.getByRole("button", { name: "Save", exact: true }).waitFor()
  })
  await step("Save as PDF, and a pasted image", async () => {
    await row("a.md").click()
    await title("a.md - Markdown Desk")
    await app.evaluate(({ dialog }, p) => { dialog.showSaveDialog = async () => ({ canceled: false, filePath: p }) }, file("out"))
    await menu("save-pdf")
    await page.getByText("Saved out.pdf").waitFor({ timeout: 15000 })
    assert.ok(readFileSync(file("out.pdf")).subarray(0, 5).toString() === "%PDF-")
    await page.evaluate((d) => window.mdDesk.fs.createImage(d, btoa("x")), file("p.png"))
    assert.equal(disk("p.png"), "x")
    await assert.rejects(page.evaluate((d) => window.mdDesk.fs.createImage(d, btoa("y")), file("p.png")), /EEXIST/)
    await assert.rejects(page.evaluate((d) => window.mdDesk.fs.createImage(d, btoa("y")), file("p.exe")), /EINVAL/)
    await menu("find")
    await page.getByRole("search").waitFor()
    await page.keyboard.press("Escape")
    await menu("headings")
    await page.getByRole("option", { name: "Hello" }).waitFor()
    await page.keyboard.press("Escape")
    await row("b.md").click()
    await title("b.md - Markdown Desk")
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
    if (process.platform === "darwin") await close()
    else await page.getByRole("button", { name: "Close", exact: true }).click()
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
  await step("looks for updates from the menu and on its own, and asks", async () => {
    await app.evaluate(({ net, shell }) => {
      global.asks = 0
      global.opened = []
      global.tag = null
      net.fetch = async (url) => {
        global.asks++
        if (url !== "https://api.github.com/repos/joaoecmachado/markdown-desk/releases/latest") throw new Error("unexpected " + url)
        if (!global.tag) throw new Error("offline")
        const v = global.tag.slice(1)
        return new Response(JSON.stringify({ tag_name: global.tag, assets: [`Markdown-Desk-Setup-${v}.exe`, `markdown-desk_${v}_amd64.deb`, `Markdown.Desk-${v}-arm64.dmg`].map((name) => ({ name })) }))
      }
      shell.openExternal = async (url) => void global.opened.push(url)
    })
    const release = (tag) => app.evaluate((_e, tag) => { global.tag = tag }, tag)
    const check = async () => { await page.getByRole("button", { name: "Help and feedback" }).click(); await page.getByRole("menuitem", { name: "Check for updates" }).click() }
    await check()
    await page.getByText("There was no answer. Check your internet connection.").waitFor()
    await release("v" + JSON.parse(readFileSync("package.json", "utf8")).version)
    await menu("check-updates")
    await page.getByText("You have the latest version").waitFor()
    await release("v99.0.0")
    await check()
    await page.getByText("Version 99.0.0 is available").waitFor()
    await page.getByRole("button", { name: "Download" }).click()
    await page.getByText("Downloading in your browser").waitFor()
    assert.match((await app.evaluate(() => global.opened)).join(), /^https:\/\/github\.com\/joaoecmachado\/markdown-desk\/releases\/download\/v99\.0\.0\/[\w.-]+$/)
    // On its own: not again on the same day, then once for each version.
    await app.evaluate(() => { process.env.UPDATE_CHECK = "1" })
    const due = () => page.evaluate(() => window.mdDesk.updates.checkIfDue())
    const asks = () => app.evaluate(() => global.asks)
    const before = await asks()
    assert.equal(await due(), null)
    assert.equal(await asks(), before)
    const tomorrow = () => app.evaluate(() => { const now = Date.now; Date.now = () => now() + 25 * 3_600_000 })
    await tomorrow()
    await page.reload()
    await page.getByText("Version 99.0.0 is available").waitFor({ timeout: 15_000 })
    await page.getByRole("button", { name: "Not now" }).click()
    await page.getByText("Version 99.0.0 is available").waitFor({ state: "detached" })
    await tomorrow()
    assert.equal(await due(), null)
    await release("v99.1.0")
    await tomorrow()
    assert.equal((await due()).version, "99.1.0")
    await tomorrow()
    await page.getByRole("button", { name: "Settings" }).click()
    await page.getByRole("menuitemcheckbox", { name: "Look for updates once a day" }).click()
    await page.getByRole("menu").waitFor({ state: "detached" })
    const off = await asks()
    assert.equal(await due(), null)
    assert.equal(await asks(), off)
    assert.equal(await page.evaluate(() => window.mdDesk.updates.mode()), "off")
  })
  await step("unsaved edits come back after a crash, and Don't save drops them", async () => {
    await content().click()
    await page.keyboard.type("precious ")
    await title("● fresh.md - Markdown Desk")
    await page.waitForTimeout(1000)
    const dead = app.waitForEvent("close")
    // From inside: on Windows app.process() is only the shell that started the app.
    await app.evaluate(() => process.kill(process.pid, "SIGKILL")).catch(() => {})
    await dead
    await launch()
    await title("● fresh.md - Markdown Desk")
    await page.getByText("Recovered 1 file with unsaved changes").waitFor()
    assert.ok((await content().innerText()).includes("precious "))
    assert.ok(!disk("fresh.md").includes("precious "))
    await app.evaluate(({ dialog }) => { dialog.showMessageBox = async () => ({ response: 1 }) })
    const gone = app.waitForEvent("close")
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].close()).catch(() => {})
    await gone
    await launch()
    await title("fresh.md - Markdown Desk")
    assert.ok(!(await content().innerText()).includes("precious "))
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
