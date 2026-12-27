// Path helpers ported from v1. They work on strings only, so Windows rules can be tested anywhere.
export type Paths = ReturnType<typeof makePaths>

/** On the web, /Notes/a.md is a file in the picked folder "Notes", so /Notes is a root. */
export function makePaths(platform: string, ignoreCase = platform === "win32") {
  const win = platform === "win32"
  const web = platform === "web"
  const sep = win ? "\\" : "/"
  const trim = (p: string) => (p.length > 1 && p.endsWith(sep) ? p.slice(0, -1) : p)

  const join = (dir: string, name: string) => (dir.endsWith(sep) ? dir + name : dir + sep + name)

  /** The folder above, or null at a root: C:\, \\server\share or /. */
  const parent = (p: string): string | null => {
    const t = trim(p)
    if (win ? /^[A-Za-z]:$/.test(t) || /^\\\\[^\\]+\\[^\\]+$/.test(t) : t === "" || t === "/") return null
    const i = t.lastIndexOf(sep)
    if (i < 0 || (web && i === 0)) return null
    const up = t.slice(0, i)
    if (!win && up === "") return "/"
    if (win && /^[A-Za-z]:$/.test(up)) return up + "\\"
    return up
  }

  const base = (p: string) => {
    const t = trim(p)
    return t.slice(t.lastIndexOf(sep) + 1) || t
  }

  /** From the root down to p. */
  const ancestors = (p: string) => {
    const out = [p]
    for (let up = parent(p); up != null; up = parent(up)) out.unshift(up)
    return out
  }

  /** A link target relative to dir; null when it climbs above the root. */
  const resolve = (dir: string, rel: string): string | null => {
    let out: string | null = dir
    let rest = win ? rel.replace(/\//g, "\\") : rel
    const drive = win ? /^[A-Za-z]:\\/.exec(rest) : null
    const share = win ? /^\\\\[^\\]+\\[^\\]+/.exec(rest) : null
    if (drive || share) {
      out = (drive ?? share)![0]
      rest = rest.slice(out.length)
    } else if (rest.startsWith(sep)) out = ancestors(dir)[0]
    for (const part of rest.split(win ? /[\\/]/ : "/")) {
      if (!part || part === ".") continue
      out = part === ".." ? parent(out) : join(out, part)
      if (out == null) return null
    }
    return out
  }

  /**
   * Windows signs in to another computer as soon as a path on it is opened. So a document may lead to the network share
   * it is on itself and to no other, and never to a device path, which can also mean a share.
   */
  const mayLead = (dir: string, path: string) => {
    if (!win || !path.startsWith("\\\\")) return true
    const share = (p: string) => /^\\\\[^\\?.][^\\]*\\[^\\]+/.exec(p)?.[0].toLowerCase()
    return share(path) != null && share(path) === share(dir)
  }

  /** Same file, same key: Windows ignores case. */
  const key = (p: string) => (ignoreCase ? trim(p).toLowerCase() : trim(p))
  const same = (a: string | null, b: string | null) => a != null && b != null && key(a) === key(b)

  return { sep, join, parent, base, ancestors, resolve, mayLead, key, same }
}
