// Drives the built web version in Chromium. Run `npm run build:web` first.
// The folder picker is a native dialog, so it is replaced by folders in the browser's private storage,
// which use the same handle API as folders on the disk.
import assert from "node:assert/strict"
import { createServer } from "node:http"
import { existsSync, readFileSync } from "node:fs"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { extname, join } from "node:path"
import { chromium } from "playwright-core"

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".png": "image/png", ".svg": "image/svg+xml", ".woff2": "font/woff2", ".webmanifest": "application/manifest+json" }
let newer = false // serves the same build as if it were the next version
let mixed = 0 // from 1: serves the next version's worker with a page from another version, and counts the page's loads
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname)
  const file = path.startsWith("/markdown-desk/") ? join("dist-web", path.slice(15) || "index.html") : ""
  if (!file || !existsSync(file)) return res.writeHead(404).end()
  if (mixed && /sw\.js$|index\.html$/.test(file)) {
    if (file.endsWith(".html")) mixed++
    return res.writeHead(200, { "content-type": TYPES[extname(file)] }).end(readFileSync(file, "utf8").replace('VERSION = "', 'VERSION = "mixed').replace("assets/index-", "assets/other-"))
  }
  res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "text/plain" }).end(newer && /sw\.js$|index\.html$/.test(file) ? readFileSync(file, "utf8").replace('VERSION = "', 'VERSION = "next').replace("<head>", '<head><meta name="newer">') : readFileSync(file))
})
await new Promise((r) => server.listen(0, "127.0.0.1", r))
const url = `http://localhost:${server.address().port}/markdown-desk/`
const web = `http://127.0.0.1:${server.address().port}/markdown-desk/licenses/geist.txt` // another origin, no network needed
const profile = await mkdtemp(join(tmpdir(), "mdd-web-"))
const executablePath = process.env.CHROME_PATH || (existsSync("/opt/pw-browsers/chromium") ? "/opt/pw-browsers/chromium" : undefined)

const errors = []
const expected = /Executing inline event handler violates/
let context, page
async function launch() {
  context = await chromium.launchPersistentContext(profile, { executablePath, channel: executablePath ? undefined : "chrome", viewport: { width: 1280, height: 800 }, args: process.platform === "linux" ? ["--no-sandbox"] : [] })
  context.setDefaultTimeout(5000)
  await context.addInitScript(() => {
    const at = async (path, make) => {
      let d = await navigator.storage.getDirectory()
      for (const p of path) d = await d.getDirectoryHandle(p, { create: make })
      return d
    }
    window.test = {
      async write(path, data) {
        const parts = path.split("/"), name = parts.pop()
        const f = await (await at(parts, true)).getFileHandle(name, { create: true })
        const out = await f.createWritable()
        await out.write(data)
        await out.close()
      },
      async read(path) {
        const parts = path.split("/"), name = parts.pop()
        return (await (await (await at(parts)).getFileHandle(name)).getFile()).text()
      },
      async remove(path) {
        const parts = path.split("/"), name = parts.pop()
        await (await at(parts)).removeEntry(name)
      },
      next: null,
    }
    window.showDirectoryPicker = async (o) => {
      test.startIn = o.startIn?.name
      if (!test.next) throw new DOMException("cancelled", "AbortError")
      return at(test.next.split("/"))
    }
    window.showSaveFilePicker = async (o) => {
      test.suggested = o.suggestedName
      if (!test.next) throw new DOMException("cancelled", "AbortError")
      const parts = test.next.split("/"), name = parts.pop()
      return (await at(parts, true)).getFileHandle(name, { create: true })
    }
    window.showOpenFilePicker = async () => {
      const parts = test.next.split("/"), name = parts.pop()
      return [await (await at(parts)).getFileHandle(name)]
    }
  })
  page = context.pages()[0]
  watch(page)
  await page.goto(url)
  await page.getByRole("banner").waitFor()
}
const watch = (p) => {
  p.on("console", (m) => m.type() === "error" && !expected.test(m.text()) && errors.push(m.text()))
  p.on("pageerror", (e) => errors.push(String(e)))
}
const until = async (what, fn) => {
  let last
  for (const end = Date.now() + 5000; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) {
    try { if ((last = await fn())) return last } catch (e) { last = e }
  }
  throw new Error(`Timed out: ${what} (last: ${last})`)
}
const step = async (name, fn) => {
  try {
    await fn()
    assert.equal(await page.evaluate(() => document.documentElement.scrollHeight - innerHeight), 0, "the window itself never scrolls")
    console.log("ok   " + name)
  }
  catch (e) {
    console.log("FAIL " + name)
    if (process.env.SMOKE_SHOT) await page.screenshot({ path: process.env.SMOKE_SHOT }).catch(() => {})
    throw e
  }
}
const title = (t) => until(`title ${t}`, async () => (await page.title()) === t)
const row = (name) => page.getByRole("button", { name, exact: true })
const content = () => page.locator(".cm-content")
const write = (path, data) => page.evaluate(([p, d]) => test.write(p, typeof d === "string" ? d : new Uint8Array(d)), [path, data])
const read = (path) => page.evaluate((p) => test.read(p), path)
const pick = async (path, key) => { await page.evaluate((p) => (test.next = p), path); await page.keyboard.press(key) }
const key = (k) => page.keyboard.press(k)
const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)

let failed = false
try {
  await launch()
  await step("starts empty, and cancelling the picker changes nothing", async () => {
    await page.getByText("Open a folder to start").waitFor()
    await key("Control+o")
    await page.waitForTimeout(200)
    assert.equal(await page.locator("[data-sonner-toast]").count(), 0)
  })
  await step("a blank file needs no folder, and asks for a place when it is saved", async () => {
    await page.getByRole("button", { name: /^New file/ }).click()
    await title("Untitled.md - Markdown Desk")
    await until("editor focus", () => content().evaluate((e) => e.contains(document.activeElement)))
    await page.keyboard.type("# Idea")
    await title("● Untitled.md - Markdown Desk")
    await key("Control+s") // the picker is cancelled
    await page.waitForTimeout(150)
    await title("● Untitled.md - Markdown Desk")
    await key("Alt+n") // no folder: another blank file
    await title("Untitled 2.md - Markdown Desk")
    await row("Untitled.md Unsaved changes").click()
    await pick("loose/idea.md", "Control+s")
    await title("idea.md - Markdown Desk")
    assert.equal(await read("loose/idea.md"), "# Idea")
    assert.equal(await page.evaluate(() => test.suggested), "Untitled.md")
    await content().click()
    await key("Control+z")
    await title("● idea.md - Markdown Desk")
    await key("Control+y")
    await title("idea.md - Markdown Desk")
    assert.equal(await page.getByText("Not saved yet").count(), 0)
  })
  await write("one/Notes/a.md", `# Hello\r\n\r\n![dot](img/dot.png)\r\n\r\n[to c](sub/c.md) [web](${web}) [out](../../x.md)\r\n\r\n<img src=x onerror="window.pwned=1"><script>window.pwned=1</script>\r\n`)
  await write("one/Notes/b.md", "# B\n")
  await write("one/Notes/latin.md", [0x23, 0x20, 0xe9, 0x0a])
  await write("one/Notes/skip.txt", "no")
  await write("one/Notes/sub/c.md", "# C\n")
  await write("one/Notes/img/dot.png", [...Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64")])
  await write("two/Notes/other.md", "# Other\n")
  await write("two/single.md", "# Single\n")
  await step("opens a folder and lists its Markdown files", async () => {
    await pick("one/Notes", "Control+o")
    await row("a.md").click()
    await title("a.md - Markdown Desk")
    assert.equal(await page.getByText("skip.txt").count(), 0)
    assert.ok(await page.getByRole("button", { name: "Parent folder" }).isDisabled(), "nothing above the picked folder")
    assert.equal(await page.getByRole("button", { name: "Type a path" }).count(), 0)
  })
  await step("preview is sanitized and shows local images", async () => {
    await page.locator("article h1#hello").waitFor()
    await until("image", async () => (await page.locator("img[alt=dot]").getAttribute("src"))?.startsWith("data:image/png"))
    assert.equal(await page.locator("article script, article [onerror]").count(), 0)
    assert.equal(await page.evaluate(() => window.pwned), undefined)
  })
  await step("Ctrl+S saves and keeps CRLF", async () => {
    await content().click()
    await key("Control+End")
    await page.keyboard.type("- one")
    await key("Enter")
    await page.keyboard.type("two")
    await title("● a.md - Markdown Desk")
    await key("Control+s")
    await title("a.md - Markdown Desk")
    const text = await read("one/Notes/a.md")
    assert.ok(text.endsWith("- one\r\n- two") && !/[^\r]\n/.test(text), JSON.stringify(text.slice(-30)))
  })
  await step("links: a file opens here, a web page in a new tab without access to this one", async () => {
    const popup = context.waitForEvent("page")
    await page.locator("article a", { hasText: "web" }).click()
    const other = await popup
    await other.waitForLoadState()
    assert.equal(await other.evaluate(() => window.opener), null)
    await other.close()
    await page.locator("article a", { hasText: "out" }).click()
    await page.locator("article a", { hasText: "to c" }).click()
    await title("c.md - Markdown Desk")
    await page.getByRole("button", { name: "Parent folder" }).click()
    await row("b.md").click()
    await title("b.md - Markdown Desk")
  })
  await step("changes made elsewhere are never overwritten silently", async () => {
    await write("one/Notes/b.md", "# Changed\n")
    await page.evaluate(() => window.dispatchEvent(new Event("focus")))
    await page.locator("article h1", { hasText: "Changed" }).waitFor()
    await content().click()
    await page.keyboard.type("mine ")
    await page.waitForTimeout(20)
    await write("one/Notes/b.md", "# Theirs\n")
    await key("Control+s")
    await page.getByText("b.md changed on disk").waitFor()
    assert.equal(await read("one/Notes/b.md"), "# Theirs\n")
    await page.getByRole("button", { name: "Reload from disk" }).click()
    await page.locator("article h1", { hasText: "Theirs" }).waitFor()
  })
  await step("a file deleted elsewhere comes back when saved", async () => {
    await content().click()
    await page.keyboard.type("back ")
    await page.evaluate(() => test.remove("one/Notes/b.md"))
    await key("Control+s")
    await title("b.md - Markdown Desk")
    assert.ok((await read("one/Notes/b.md")).includes("back"))
  })
  await step("a non-UTF-8 file is refused", async () => {
    await row("latin.md").click()
    await page.getByText(/isn't UTF-8/).waitFor()
    await title("b.md - Markdown Desk")
  })
  await step("new file with Alt+N: duplicates refused, .md added", async () => {
    await key("Alt+n")
    const name = page.getByLabel("File name")
    await name.fill("a")
    await key("Enter")
    await page.getByText("a.md already exists in this folder.").waitFor()
    await name.fill("fresh")
    await key("Enter")
    await title("fresh.md - Markdown Desk")
    assert.equal(await read("one/Notes/fresh.md"), "# fresh\n")
  })
  await step("a second folder with the same name keeps the first one's drafts apart", async () => {
    await content().click()
    await page.keyboard.type("draft ")
    await pick("two/Notes", "Control+o")
    await row("other.md").click()
    await title("other.md - Markdown Desk")
    await page.getByText("1 unsaved").waitFor()
    await key("Control+Alt+s")
    await page.getByText("Saved 1 file").waitFor()
    assert.ok((await read("one/Notes/fresh.md")).includes("draft"))
  })
  await step("one file on its own opens, and is found inside an open folder", async () => {
    await pick("two/single.md", "Control+Shift+o")
    await title("single.md - Markdown Desk")
    await content().click()
    await page.keyboard.type("x")
    await key("Control+s")
    await title("single.md - Markdown Desk")
    assert.ok((await read("two/single.md")).includes("x"))
    await key("Alt+n")
    await page.getByLabel("File name").fill("no")
    await key("Enter")
    await page.getByText(/open a folder first/).waitFor()
    await key("Escape")
    await content().click()
    await page.keyboard.type("moved ")
    const show = page.getByRole("button", { name: "Show its folder" })
    await show.click() // the picker is cancelled
    await until("picker", () => page.evaluate(() => test.startIn === "single.md"))
    await page.evaluate(() => (test.next = "one/Notes/sub"))
    await show.click()
    await page.getByText(/it isn't in "sub", so pick the folder that holds it/).waitFor()
    await page.evaluate(() => (test.next = "two"))
    await show.click()
    await row("Notes").waitFor()
    assert.equal(await page.evaluate(() => test.startIn), "single.md")
    await title("● single.md - Markdown Desk")
    assert.equal(await show.count(), 0)
    assert.equal(await row("single.md Unsaved changes").getAttribute("aria-current"), "true")
    await content().click()
    await key("Control+z")
    await until("undone", async () => !(await content().innerText()).includes("moved "))
    await key("Control+y")
    await until("redone", async () => (await content().innerText()).includes("moved "))
    await key("Control+s")
    await title("single.md - Markdown Desk")
    assert.ok((await read("two/single.md")).includes("moved "))
    await pick("one/Notes/sub/c.md", "Control+Shift+o")
    await title("c.md - Markdown Desk")
    await page.getByRole("button", { name: "Parent folder" }).click()
    await row("a.md").click()
  })
  await step("a blank file saved over an open one replaces it, and lands in the open folder", async () => {
    await write("one/Notes/over.md", "old\n")
    await pick("one/Notes/over.md", "Control+Shift+o")
    await title("over.md - Markdown Desk")
    await page.getByRole("button", { name: "New blank file" }).click()
    await title("Untitled.md - Markdown Desk")
    await until("editor focus", () => content().evaluate((e) => e.contains(document.activeElement)))
    await page.keyboard.type("new")
    await row("a.md").click()
    await title("a.md - Markdown Desk")
    await row("Untitled.md Unsaved changes").click()
    await key("Control+s")
    await title("over.md - Markdown Desk")
    assert.equal(await read("one/Notes/over.md"), "new")
    assert.equal(await content().innerText(), "new")
    await row("a.md").click()
    await row("over.md").click()
    await title("over.md - Markdown Desk")
    assert.equal(await content().innerText(), "new")
  })
  await step("Close folder goes home, keeps unsaved edits, and a restart stays home", async () => {
    await row("a.md").click()
    await title("a.md - Markdown Desk")
    await content().click()
    await page.keyboard.type("kept ")
    await title("● a.md - Markdown Desk")
    await page.getByRole("button", { name: "Close folder" }).click()
    await page.getByText("Open a folder to start").waitFor()
    await title("Markdown Desk")
    await page.getByRole("region", { name: "Unsaved files" }).getByRole("button", { name: "a.md" }).click()
    await title("● a.md - Markdown Desk")
    assert.ok((await content().innerText()).includes("kept "))
    await key("Control+s")
    await title("a.md - Markdown Desk")
    await page.getByRole("button", { name: "Close folder" }).click()
    await page.getByText("Open a folder to start").waitFor()
    assert.equal(await page.getByRole("region", { name: "Unsaved files" }).count(), 0)
    await page.reload()
    await page.getByText("Open a folder to start").waitFor()
    assert.equal(await page.getByRole("button", { name: /Reopen/ }).count(), 0)
    await pick("one/Notes", "Control+o")
    await row("fresh.md").waitFor()
  })
  await step("Help opens the releases page and the feedback forms", async () => {
    const hrefs = {}
    await page.getByRole("button", { name: "Help and feedback" }).click()
    for (const name of ["What's new", "Report a bug", "Suggest an idea"]) {
      const item = page.getByRole("menuitem", { name })
      assert.equal(await item.getAttribute("target"), "_blank")
      hrefs[name] = new URL(await item.getAttribute("href"))
    }
    assert.match(hrefs["What's new"].pathname, /\/markdown-desk\/releases$/)
    const bug = hrefs["Report a bug"].searchParams
    assert.equal(bug.get("template"), "bug.yml")
    assert.match(bug.get("version"), /^\d+\.\d+\.\d+ web/)
    assert.equal(hrefs["Suggest an idea"].searchParams.get("template"), "idea.yml")
    await key("Escape")
    await page.getByRole("menu").waitFor({ state: "detached" })
  })
  await step("quick open, columns and theme", async () => {
    await key("Control+p")
    await page.getByPlaceholder("Open a file in this folder").fill("frsh")
    await key("Enter")
    await title("fresh.md - Markdown Desk")
    const middle = await page.getByLabel("Columns shown").evaluate((e) => { const r = e.getBoundingClientRect(); return r.left + r.width / 2 - innerWidth / 2 })
    assert.ok(Math.abs(middle) < 1, `the column switch is ${middle}px off the middle`)
    await key("Control+2")
    await until("source hidden", async () => (await content().count()) === 0)
    await key("Control+2")
    await content().waitFor()
    const light = await background()
    await page.getByRole("button", { name: "Theme" }).click()
    await page.getByRole("menuitemradio", { name: "Dark" }).click()
    await until("dark", async () => (await background()) !== light)
    await page.getByRole("menu").waitFor({ state: "detached" }) // closing it moves the focus
    assert.ok(await page.locator("header svg.lucide-moon").isVisible(), "dark: classes follow too")
    assert.equal(await page.locator("meta[name=theme-color]").getAttribute("content"), "#0a0a0a", "the title bar follows")
  })
  await step("leaving with unsaved edits asks first", async () => {
    await content().click()
    await page.keyboard.type("z")
    await title("● fresh.md - Markdown Desk")
    const asked = page.waitForEvent("dialog")
    const going = page.reload({ timeout: 2000 }).catch(() => {})
    const dialog = await asked
    assert.equal(dialog.type(), "beforeunload")
    await dialog.dismiss()
    await going
    await key("Control+s")
    await title("fresh.md - Markdown Desk")
  })
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true))
  await step("Update ready: refuses mixed files, keeps unsaved edits if refused, then loads the new version", async () => {
    const button = page.getByRole("button", { name: "Update ready" })
    const isNew = () => page.evaluate(() => !!document.querySelector("meta[name=newer]"))
    await page.reload() // now it runs from the stored copy
    await until("stored copy", () => page.evaluate(() => !!navigator.serviceWorker.controller))
    await row("fresh.md").click()
    await title("fresh.md - Markdown Desk")
    assert.equal(await button.count(), 0)
    const stored = () => page.evaluate(() => caches.keys())
    const before = await stored()
    mixed = 1
    await page.evaluate(() => navigator.serviceWorker.ready.then((r) => r.update()).then(() => true, () => true))
    await until("a mixed update is refused", async () => mixed > 1 && (await page.evaluate(() => navigator.serviceWorker.ready.then((r) => !r.installing && !r.waiting))))
    assert.deepEqual(await stored(), before)
    assert.equal(await button.count(), 0)
    mixed = 0
    newer = true
    await page.evaluate(() => navigator.serviceWorker.ready.then((r) => r.update()).then(() => true))
    await button.waitFor()
    assert.equal(await isNew(), false)
    await content().click()
    await page.keyboard.type("y")
    await title("● fresh.md - Markdown Desk")
    const asked = page.waitForEvent("dialog")
    const clicked = button.click({ noWaitAfter: true })
    const dialog = await asked
    assert.equal(dialog.type(), "beforeunload")
    await dialog.dismiss()
    await clicked
    await title("● fresh.md - Markdown Desk")
    assert.equal(await isNew(), false)
    await key("Control+s")
    await title("fresh.md - Markdown Desk")
    await button.click()
    await until("new version", isNew)
    await title("fresh.md - Markdown Desk")
    assert.equal(await button.count(), 0)
  })
  await context.close()
  server.closeAllConnections()
  await new Promise((r) => server.close(r))
  await launch()
  await step("after a restart with the server gone, the app, folder, file and theme are back", async () => {
    await title("fresh.md - Markdown Desk")
    await row("a.md").click()
    await page.locator("article h1#hello").waitFor()
    assert.ok(await page.locator("header svg.lucide-moon").isVisible())
  })
  await step("a file from a folder used before opens in that folder", async () => {
    await pick("two/single.md", "Control+Shift+o")
    await title("single.md - Markdown Desk")
    await row("Notes").waitFor()
    await pick("one/Notes/a.md", "Control+Shift+o")
    await title("a.md - Markdown Desk")
    await row("fresh.md").waitFor()
  })
  await context.addInitScript(() => {
    let state = "prompt"
    FileSystemHandle.prototype.queryPermission = async () => state
    FileSystemHandle.prototype.requestPermission = async () => (state = test.deny ? "denied" : "granted")
  })
  await step("when the browser wants a click first, Reopen brings the folder back", async () => {
    await page.reload()
    await page.getByRole("button", { name: "Reopen Notes" }).click()
    await title("a.md - Markdown Desk")
  })
  await step("a folder used before needs one click when the browser wants to ask, and no picker", async () => {
    await page.reload()
    await page.getByRole("button", { name: "Reopen Notes" }).waitFor()
    await pick("two/single.md", "Control+Shift+o")
    await page.evaluate(() => (test.next = null))
    await page.getByRole("button", { name: "Show its folder" }).click()
    await row("Notes").waitFor()
    await title("single.md - Markdown Desk")
    await pick("one/Notes/a.md", "Control+Shift+o")
    await title("a.md - Markdown Desk")
    await row("fresh.md").waitFor()
  })
  const recent = (kind) => page.getByRole("region", { name: `Recent ${kind}` })
  const goHome = async () => { await page.getByRole("button", { name: "Close folder" }).click(); await page.getByText("Open a folder to start").waitFor() }
  await step("recent files and folders reopen after a restart, without a picker", async () => {
    await write("three/alone.md", "# Alone\n")
    await pick("three/alone.md", "Control+Shift+o")
    await title("alone.md - Markdown Desk")
    await page.evaluate(() => (test.next = null))
    await goHome()
    assert.match((await recent("files").getByRole("button").allInnerTexts()).join(), /^alone\.md,a\.md\s+Notes,single\.md/)
    await page.reload()
    await recent("files").getByRole("button", { name: /^a\.md/ }).click()
    await title("a.md - Markdown Desk")
    await row("fresh.md").waitFor()
    await goHome()
    await page.reload()
    await recent("files").getByRole("button", { name: "alone.md" }).click()
    await title("alone.md - Markdown Desk")
    await goHome()
    await page.reload()
    await page.evaluate(() => (test.deny = true))
    await recent("folders").getByRole("button", { name: "Notes", exact: true }).click()
    await page.waitForTimeout(200)
    assert.equal(await page.title(), "Markdown Desk", "refused: still at home, and still listed")
    await page.reload()
    await recent("folders").getByRole("button", { name: "Notes", exact: true }).click()
    await row("fresh.md").waitFor()
  })
  await step("opening another folder replaces the one to reopen", async () => {
    await page.reload()
    await page.getByRole("button", { name: "Reopen Notes" }).waitFor()
    await pick("three", "Control+o")
    await row("alone.md").waitFor()
    await goHome()
    assert.equal(await page.getByRole("button", { name: /Reopen/ }).count(), 0)
    assert.equal((await recent("folders").getByRole("button").first().innerText()).trim(), "three")
  })
  await step("folders kept by version 2.1 still open, under their own names", async () => {
    await page.evaluate(() => new Promise((done) => {
      const open = indexedDB.open("markdown-desk", 1)
      open.onsuccess = () => {
        const s = open.result.transaction("kv", "readwrite").objectStore("kv")
        s.get("folders").onsuccess = (e) => (s.put(e.target.result.map((k) => k.handle), "folders").onsuccess = () => (open.result.close(), done()))
      }
    }))
    await page.reload()
    await recent("folders").getByRole("button", { name: "three" }).click()
    await row("alone.md").waitFor()
    await goHome()
  })
  await step("a recent file that is gone says so and leaves the list, and the list can be cleared", async () => {
    await page.evaluate(() => test.remove("three/alone.md"))
    await recent("files").getByRole("button", { name: /^alone\.md/ }).click()
    await page.getByText(/Can't open .*alone\.md: it no longer exists/).waitFor()
    await until("off the list", async () => (await recent("files").getByRole("button", { name: /^alone\.md/ }).count()) === 0)
    const count = await recent("files").getByRole("button").count()
    await recent("files").getByRole("button").first().click({ button: "right" })
    await page.getByRole("menuitem", { name: "Remove from list" }).click()
    await until("removed", async () => (await recent("files").getByRole("button").count()) === count - 1)
    await page.getByRole("button", { name: "Clear recent" }).click()
    await page.reload()
    await page.getByText("Open a folder to start").waitFor()
    assert.equal(await page.getByText("Recent").count(), 0)
    await pick("one/Notes/a.md", "Control+Shift+o")
    await title("a.md - Markdown Desk")
    await page.getByRole("button", { name: "Show its folder" }).or(row("fresh.md")).first().waitFor()
    if (!(await row("fresh.md").count())) await page.getByRole("button", { name: "Show its folder" }).click()
    await row("fresh.md").waitFor()
  })
  await step("a refused save says so and keeps the edit", async () => {
    await page.reload()
    await page.getByRole("button", { name: "Reopen Notes" }).click()
    await title("a.md - Markdown Desk")
    await page.evaluate(() => { test.deny = true; FileSystemHandle.prototype.queryPermission = async () => "denied"; FileSystemHandle.prototype.requestPermission = async () => "denied" })
    await content().click()
    await page.keyboard.type("q")
    await key("Control+s")
    await page.getByText("Couldn't save a.md: access was refused.").waitFor()
    await title("● a.md - Markdown Desk")
  })
  await step("other browsers get an explanation", async () => {
    const other = await context.newPage()
    watch(other)
    await other.addInitScript(() => delete Window.prototype.showDirectoryPicker && delete window.showDirectoryPicker)
    await other.goto(url)
    await other.getByText("Open this page in Edge or Chrome").waitFor()
  })
  await step("no errors in the console", async () => assert.deepEqual(errors, []))
} catch (e) {
  failed = true
  console.error(e)
  console.error("Console errors:", errors)
} finally {
  await context?.close().catch(() => {})
  server.close()
  await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {})
}
process.exit(failed ? 1 : 0)
