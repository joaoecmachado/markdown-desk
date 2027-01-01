import { describe, expect, it } from "vitest"
import { describeSystem, makeLinks } from "../src/lib/links"
import { readdirSync, readFileSync } from "node:fs"
import { createRequire } from "node:module"
import { decodeText, fromLines, fromText, type Line } from "../src/lib/convert"
import { pickLanguage, plural, setWords, t } from "../src/lib/i18n"
import { es } from "../src/locales/es"
import { fr } from "../src/locales/fr"
import { pt } from "../src/locales/pt"
import { type Edit, makeLink, toggleMark } from "../src/lib/format"
import { headings } from "../src/lib/headings"
import { markdown } from "../src/lib/markdown"
import { makePaths } from "../src/lib/paths"
import { badFileName, countLines, countWords, norm, slug, splitFrontMatter, toDisk, usesCrlf } from "../src/lib/text"

const w = makePaths("win32")
const p = makePaths("linux")

describe("Windows paths", () => {
  it("stops at drive and share roots", () => {
    expect(w.parent("C:\\")).toBeNull()
    expect(w.parent("C:\\notes")).toBe("C:\\")
    expect(w.parent("C:\\notes\\a.md")).toBe("C:\\notes")
    expect(w.parent("\\\\srv\\share")).toBeNull()
    expect(w.parent("\\\\srv\\share\\a.md")).toBe("\\\\srv\\share")
  })
  it("joins, names and lists ancestors", () => {
    expect(w.join("C:\\", "a.md")).toBe("C:\\a.md")
    expect(w.base("C:\\notes\\")).toBe("notes")
    expect(w.base("C:\\")).toBe("C:")
    expect(w.ancestors("C:\\a\\b")).toEqual(["C:\\", "C:\\a", "C:\\a\\b"])
  })
  it("resolves links", () => {
    expect(w.resolve("C:\\a\\b", "../c/d.md")).toBe("C:\\a\\c\\d.md")
    expect(w.resolve("C:\\a", "D:/x/../y.md")).toBe("D:\\y.md")
    expect(w.resolve("C:\\a", "/y.md")).toBe("C:\\y.md")
    expect(w.resolve("C:\\a", "\\\\srv\\share\\y.md")).toBe("\\\\srv\\share\\y.md")
    expect(w.resolve("C:\\a", "../../../y.md")).toBeNull()
  })
  it("ignores case", () => {
    expect(w.same("C:\\Notes\\A.md", "c:\\notes\\a.MD")).toBe(true)
  })
})

describe("Web paths", () => {
  const web = makePaths("web", true)
  it("treats the picked folder as the root", () => {
    expect(web.parent("/Notes")).toBeNull()
    expect(web.parent("/Notes/a.md")).toBe("/Notes")
    expect(web.ancestors("/Notes/sub")).toEqual(["/Notes", "/Notes/sub"])
    expect(web.same("/Notes/A.md", "/notes/a.md")).toBe(true)
  })
})

describe("POSIX paths", () => {
  it("handles the root", () => {
    expect(p.parent("/")).toBeNull()
    expect(p.parent("/a")).toBe("/")
    expect(p.base("/")).toBe("/")
    expect(p.ancestors("/a/b")).toEqual(["/", "/a", "/a/b"])
  })
  it("resolves links and respects case", () => {
    expect(p.resolve("/a/b", "./../c.md")).toBe("/a/c.md")
    expect(p.resolve("/a/b", "/c.md")).toBe("/c.md")
    expect(p.same("/A.md", "/a.md")).toBe(false)
  })
})

describe("text", () => {
  it("round-trips CRLF", () => {
    const disk = "a\r\nb\r\n"
    expect(toDisk(norm(disk), usesCrlf(disk))).toBe(disk)
    expect(toDisk(norm("a\nb"), usesCrlf("a\nb"))).toBe("a\nb")
  })
  it("splits front matter, also after a BOM", () => {
    expect(splitFrontMatter("\uFEFF---\na: 1\n---\n# x")).toEqual({ front: "a: 1", body: "# x" })
    expect(splitFrontMatter("# x\n---\n")).toEqual({ front: null, body: "# x\n---\n" })
  })
  it("checks file names", () => {
    expect(badFileName("a?b")).toMatch(/can't contain/)
    expect(badFileName("nul.md")).toMatch(/reserves/)
    expect(badFileName("notes 1.md")).toBeNull()
  })
  it("counts and slugs", () => {
    expect(countWords(" a  b\nc ")).toBe(3)
    expect(countLines("a\nb\n")).toBe(3)
    expect(slug("Olá, Mundo 2!")).toBe("olá-mundo-2")
  })
})

describe("feedback links", () => {
  it("name the real browser, not the placeholder brands", () => {
    const brands = [{ brand: "Not/A)Brand", version: "8" }, { brand: "Chromium", version: "143" }, { brand: "Microsoft Edge", version: "143" }]
    expect(describeSystem({ platform: "Windows", brands })).toBe("Windows, Microsoft Edge 143")
    expect(describeSystem({ platform: "Windows", brands: brands.slice(0, 2) })).toBe("Windows, Chromium 143")
    expect(describeSystem(undefined)).toBe("")
  })
  it("fill in the version and system, which are fields of the form", () => {
    const q = new URL(makeLinks("2.0.0 web (1a2b3c4)", "Windows, Microsoft Edge 143")["report-bug"]).searchParams
    expect(Object.fromEntries(q)).toEqual({ template: "bug.yml", version: "2.0.0 web (1a2b3c4)", system: "Windows, Microsoft Edge 143" })
    const form = readFileSync(".github/ISSUE_TEMPLATE/bug.yml", "utf8")
    for (const id of ["version", "system"]) expect(form).toMatch(new RegExp(`id: ${id}\\r?\\n`))
  })
})

/** Shows the result with the selection as [ ] or the cursor as |. */
const after = (marked: string, fn: (doc: string, from: number, to: number) => Edit) => {
  const from = marked.indexOf("«") < 0 ? marked.indexOf("|") : marked.indexOf("«")
  const to = marked.indexOf("»") < 0 ? from : marked.indexOf("»") - 1
  let doc = marked.replace(/[«»|]/g, "")
  const e = fn(doc, from, to)
  for (const c of [...e.changes].reverse()) doc = doc.slice(0, c.from) + c.insert + doc.slice(c.to)
  return e.anchor === e.head ? doc.slice(0, e.head) + "|" + doc.slice(e.head) : doc.slice(0, e.anchor) + "«" + doc.slice(e.anchor, e.head) + "»" + doc.slice(e.head)
}
const bold = (s: string) => after(s, (d, a, b) => toggleMark(d, a, b, 2))
const italic = (s: string) => after(s, (d, a, b) => toggleMark(d, a, b, 1))

describe("bold and italic", () => {
  it("goes on and off again", () => {
    for (const [plain, marked] of [["a «b c» d", "a **«b c»** d"], ["one wo|rd", "one **wo|rd**"], ["a | b", "a **|** b"]]) {
      expect(bold(plain)).toBe(marked)
      expect(bold(marked)).toBe(plain)
    }
    expect(italic("«x»")).toBe("*«x»*")
    expect(bold("«**x**»")).toBe("«x»")
  })
  it("combines", () => {
    expect(italic("**«x»**")).toBe("***«x»***")
    expect(bold("***«x»***")).toBe("*«x»*")
    expect(italic("***«x»***")).toBe("**«x»**")
  })
  it("marks each line's text, not its list or heading marks", () => {
    expect(bold("«- a\n\n2. b \n# c»")).toBe("- **«a**\n\n2. **b** \n# **c»**")
    expect(bold("- **«a**\n- **b»**")).toBe("- «a\n- b»")
    expect(bold("- **«a**\n- b»")).toBe("- **«a**\n- **b»**")
  })
  it("makes links", () => {
    expect(after("see «this»", makeLink)).toBe("see [this](|)")
    expect(after("«https://a.b/c»", makeLink)).toBe("[|](https://a.b/c)")
    expect(after("a | b", makeLink)).toBe("a [|]() b")
  })
})

it("lists headings with their place in the source", () => {
  const text = "---\ntitle: x\n---\n\n# One **two** `three`\n\ntext\n\n```\n# not this\n```\n\n> # nor this\n\nUnder\n---\n\n<h2 align=\"center\">Raw</h2>\n\n### Last ###\n"
  const found = headings(text)
  expect(found.map((h) => [h.level, h.text])).toEqual([[1, "One two three"], [2, "Under"], [2, "Raw"], [3, "Last"]])
  expect(found.map((h) => text.slice(h.pos, h.pos + 5))).toEqual(["# One", "Under", "<h2 a", "### L"])
})

describe("plain text to Markdown", () => {
  it("reads the usual encodings", () => {
    expect(decodeText(new Uint8Array([0xe9, 0x74, 0xe9]))).toBe("été")
    expect(decodeText(new TextEncoder().encode("\uFEFFété"))).toBe("été")
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0xe9, 0x00]))).toBe("é")
  })
  it("keeps line breaks, lists and angle brackets", () => {
    expect(fromText("Ana\r\nRua 1\r\n\r\n\r\n\u2022 one\r\n\u2022 two\r\n")).toBe("Ana  \nRua 1\n\n- one\n- two\n")
    expect(fromText("a <b> c < d")).toBe("a \\<b> c < d\n")
    expect(fromText("    First words\nsecond line")).toBe("First words  \nsecond line\n")
  })
  it("ignores the line breaks of text wrapped at a fixed width", () => {
    const line = "words that fill a line of about seventy characters as old programs do"
    expect(fromText(`${line}\n${line}\n${line}\nend`)).not.toContain("  \n")
  })
})

describe("PDF lines to Markdown", () => {
  const line = (text: string, y: number, o: Partial<Line> = {}): Line => {
    const x = o.x ?? 50
    const right = o.right ?? x + text.length * 5
    return { text, x, y, right, size: 10, page: 1, cells: [{ text, x, right }], ...o }
  }
  it("finds headings by size, joins paragraphs and cut words", () => {
    const long = "This line reaches the right side of the page, as most of them do, coop-"
    expect(fromLines([line("Big", 700, { size: 18 }), line(long, 670), line("eration goes on.", 658), line("New one.", 630)], 1))
      .toBe("# Big\n\nThis line reaches the right side of the page, as most of them do, cooperation goes on.\n\nNew one.\n")
  })
  it("nests lists and builds tables", () => {
    const row = (a: string, b: string, y: number) => line(`${a} ${b}`, y, { cells: [{ text: a, x: 50, right: 80 }, { text: b, x: 200, right: 230 }] })
    expect(fromLines([line("• a", 700), line("– b", 688, { x: 70 }), line("• c", 676), row("H", "I", 640), row("1", "2|3", 628), line("more", 616, { x: 200 }), row("4", "5", 604)], 1))
      .toBe("- a\n    - b\n- c\n\n| H | I |\n| --- | --- |\n| 1 | 2\\|3 more |\n| 4 | 5 |\n")
  })
  it("keeps text that looks like an image as text", () => {
    expect(fromLines([line("![x](//server/share/a.png)", 700)], 1)).toBe("\\![x](//server/share/a.png)\n")
  })
  it("drops page headers and numbers", () => {
    const page = (n: number) => [line("The Book", 800, { page: n }), line(`Text of ${"abc"[n - 1]}.`, 600, { page: n }), line(`${n}`, 20, { page: n })]
    expect(fromLines([1, 2, 3].flatMap(page), 3)).toBe("Text of a.\n\nText of b.\n\nText of c.\n")
  })
})

describe("languages", () => {
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join()
  it("follows the system's first known language", () => {
    expect(pickLanguage("system", ["de-DE", "pt-BR", "en-US"])).toBe("pt")
    expect(pickLanguage("system", ["ja"])).toBe("en")
    expect(pickLanguage("fr", ["es"])).toBe("fr")
  })
  it("keeps the same blanks in every translation, and has none left over", () => {
    const source = ["src", "src/components", "src/components/ui", "src/lib", "src/web"].flatMap((d) => readdirSync(d).filter((f) => /\.tsx?$/.test(f)).map((f) => readFileSync(`${d}/${f}`, "utf8"))).join("\n").replaceAll("\\'", "'").replaceAll("\\\\", "\\")
    for (const key of Object.keys(es) as (keyof typeof es)[]) {
      for (const words of [es, fr, pt]) expect(holes(words[key]), key).toBe(holes(key))
      expect(source.includes(`"${key}"`) || source.includes(`'${key}'`), `unused: ${key}`).toBe(true)
    }
  })
  it("has every native menu text", () => {
    const { TEXT, LANGUAGES, pick } = createRequire(import.meta.url)("../main-text.js")
    const main = readFileSync("main.js", "utf8").replaceAll("\\'", "'")
    const used = [...main.matchAll(/\b(?:t|item|inEditor)\('(.+?)'(?=[),])/g)].map((m) => m[1])
    expect(used.length).toBeGreaterThan(40)
    for (const l of ["es", "fr", "pt"]) for (const key of used) expect(TEXT[l][key], `${l}: ${key}`).toBeTruthy()
    for (const key of Object.keys(TEXT.es)) expect(used, `unused: ${key}`).toContain(key)
    expect(Object.keys(LANGUAGES)).toEqual(["en", "es", "fr", "pt"])
    expect(pick("system", ["fr-CA"])).toBe("fr")
  })
  it("fills in and counts", () => {
    globalThis.document ??= { documentElement: {} } as Document
    setWords("pt")
    expect(t("Saved {name}", { name: "a.md" })).toBe("a.md guardado")
    expect([1, 2].map((n) => plural(n, "Saved 1 file", "Saved {n} files"))).toEqual(["1 ficheiro guardado", "2 ficheiros guardados"])
    setWords("en")
  })
})

describe("paths a document may lead to", () => {
  const may = makePaths("win32").mayLead
  it("keeps to this computer, or to the share the document is on", () => {
    expect(may("C:\\docs", "C:\\docs\\a.png")).toBe(true)
    expect(may("C:\\docs", "D:\\a.png")).toBe(true)
    expect(may("\\\\srv\\Notes\\sub", "\\\\SRV\\notes\\a.png")).toBe(true)
    expect(may("\\\\srv\\Notes", "\\\\srv\\other\\a.png")).toBe(false)
    expect(may("\\\\srv\\Notes", "C:\\a.png")).toBe(true)
  })
  it("refuses other computers, however they are written", () => {
    const p = makePaths("win32")
    for (const rel of ["//evil/s/a.png", "\\\\evil\\s\\a.png", "/\\evil/s/a.png", "//evil@80/dav/a.png", "//evil@SSL/dav/a.png", "//?/UNC/evil/s/a.png", "//./UNC/evil/s/a.png", "//?/C:/a.png"])
      for (const dir of ["C:\\docs", "\\\\srv\\Notes", "\\\\?\\UNC\\srv\\Notes", "\\\\?\\C:\\docs"]) {
        const path = p.resolve(dir, rel)!
        expect(may(dir, path), `${rel} from ${dir}`).toBe(false)
      }
  })
  it("changes nothing on other systems", () => {
    expect(makePaths("linux").mayLead("/docs", "/other/a.png")).toBe(true)
    expect(makePaths("web").mayLead("/Notes", "/Notes/a.png")).toBe(true)
  })
})

describe("what GitHub adds to Markdown", () => {
  const html = (s: string) => markdown.parse(s, { async: false })
  it.each(["It costs $5 and $10.", "US$5 to US$6", "from $5-$10", "\\$a\\$ and \\$b", "a $ b $ c", "`$x$`", "$", "$$", "1$2$3"])("%s is not maths", (s) => expect(html(s)).not.toContain("math"))
  it("maths keeps its characters", () => {
    expect(html("Mass $a_1 b_2 < c*d*$.")).toContain('<span class="math">a_1 b_2 &lt; c*d*</span>')
    expect(html("($x$), $y$-axis")).toBe('<p>(<span class="math">x</span>), <span class="math">y</span>-axis</p>\n')
    expect(html("text\n$$\na \\\\\nb\n$$\nmore")).toBe('<p>text</p>\n<div class="math">a \\\\\nb</div>\n<p>more</p>\n')
    expect(html("so $$x$$ it is")).toContain('<span class="math display">x</span>')
    expect(html("$`a$b`$")).toContain('<span class="math">a$b</span>')
  })
  it("footnotes", () => {
    expect(html("A[^1].\n\n[^1]: One\ntwo\n\n    three\n\nAfter")).toBe(
      '<p>A<sup data-footnote-ref="1"></sup>.</p>\n<div data-footnote="1"><p>One\ntwo</p>\n<p>three</p>\n</div>\n<p>After</p>\n')
    expect(html("[^a]: x\n[^b]: y\n# H")).toBe('<div data-footnote="a"><p>x</p>\n</div>\n<div data-footnote="b"><p>y</p>\n</div>\n<h1>H</h1>\n')
    expect(html('[^"><img src=x>]')).not.toContain("<sup data-footnote-ref=\"\">")
  })
  it("heading places stay right around them", () => {
    const s = "$$\n# no\n$$\n\n[^1]: # no\n\n# Yes $x$[^1]\n"
    expect(headings(s)).toEqual([{ level: 1, text: "Yes x", pos: s.indexOf("# Yes") }])
  })
})

describe("looking for updates", () => {
  const { newer, fileFor, findUpdate, isDue } = createRequire(import.meta.url)("../updates.js")
  const windows = { platform: "win32", arch: "x64", env: {} }
  const release = (tag: unknown, ...assets: string[]) => async () => new Response(JSON.stringify({ tag_name: tag, html_url: "https://evil.example", assets: assets.map((name) => ({ name, browser_download_url: "https://evil.example/x.exe" })) }))
  it("compares versions as numbers", () => {
    expect([newer("2.10.0", "2.9.9"), newer("3.0.0", "2.9.9"), newer("2.5.1", "2.5.0")]).toEqual([true, true, true])
    expect([newer("2.5.0", "2.5.0"), newer("2.4.9", "2.5.0"), newer("1.9.9", "2.0.0")]).toEqual([false, false, false])
  })
  it("picks the file that replaces this copy, by the names electron-builder gives them", () => {
    const { build } = JSON.parse(readFileSync("package.json", "utf8"))
    const name = (pattern: string) => pattern.replace("${version}", "9.9.9").replace("${ext}", "exe")
    expect(fileFor("9.9.9", windows)).toBe(name(build.nsis.artifactName))
    expect(fileFor("9.9.9", { ...windows, env: { PORTABLE_EXECUTABLE_FILE: "x" } })).toBe(name(build.portable.artifactName))
    expect(fileFor("9.9.9", { platform: "linux", arch: "x64", env: {} })).toBe("markdown-desk_9.9.9_amd64.deb")
    expect(fileFor("9.9.9", { platform: "linux", arch: "x64", env: { APPIMAGE: "x" } })).toBe("Markdown.Desk-9.9.9.AppImage")
    expect(fileFor("9.9.9", { platform: "darwin", arch: "x64", env: {} })).toBe(null)
  })
  it("only ever leads to this project's releases", async () => {
    expect(await findUpdate(release("v9.9.9", "Markdown-Desk-Setup-9.9.9.exe"), "2.5.0", windows)).toEqual({
      version: "9.9.9", file: true, url: "https://github.com/joaoecmachado/markdown-desk/releases/download/v9.9.9/Markdown-Desk-Setup-9.9.9.exe" })
    expect(await findUpdate(release("v9.9.9", "other.exe"), "2.5.0", windows)).toEqual({ version: "9.9.9", file: false, url: "https://github.com/joaoecmachado/markdown-desk/releases/tag/v9.9.9" })
    expect(await findUpdate(release("v2.5.0"), "2.5.0", windows)).toBe(null)
    for (const tag of ["v9.9.9/../../x", "9.9.9", "v9.9", null]) await expect(findUpdate(release(tag), "2.5.0", windows)).rejects.toThrow("EREFUSED")
    await expect(findUpdate(async () => new Response("", { status: 403 }), "2.5.0", windows)).rejects.toThrow("EREFUSED")
    await expect(findUpdate(async () => { throw new Error("net::ERR") }, "2.5.0", windows)).rejects.toThrow("EOFFLINE")
  })
  it("looks once a day unless turned off", () => {
    const now = 1e12, hour = 3_600_000
    expect([isDue({}, now), isDue({ updatesChecked: now - 25 * hour }, now), isDue({ updatesChecked: now + 99 * hour }, now)]).toEqual([true, true, true])
    expect([isDue({ updatesChecked: now - hour }, now), isDue({ updates: false }, now)]).toEqual([false, false])
  })
})
