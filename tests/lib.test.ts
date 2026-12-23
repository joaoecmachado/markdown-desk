import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { describeSystem, makeLinks } from "../src/lib/links"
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
