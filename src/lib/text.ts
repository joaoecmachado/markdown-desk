import { t } from "@/lib/i18n"

export const MD = /\.(md|markdown|mdx)$/i

export const byName = (a: string, b: string) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" })

/** The editor works on \n; the file gets its own line endings back on save. */
export const norm = (t: string) => t.replace(/\r\n?/g, "\n")
export const usesCrlf = (t: string) => /\r\n/.test(t)
export const toDisk = (t: string, crlf: boolean) => (crlf ? t.replace(/\n/g, "\r\n") : t)

export const countWords = (t: string) => (t.match(/\S+/g) || []).length
export const countLines = (t: string) => t.split("\n").length

export const slug = (t: string) =>
  t.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-")

export function splitFrontMatter(t: string): { front: string | null; body: string } {
  const text = t.replace(/^\uFEFF/, "")
  const m = /^---\n([\s\S]*?)\n---(?:\n|$)/.exec(text)
  return m ? { front: m[1], body: text.slice(m[0].length) } : { front: null, body: text }
}

/** Returns why a name can't be used, or null. */
export function badFileName(name: string): string | null {
  if (/[\\/:*?"<>|\u0000-\u001f]/.test(name)) return t('A file name can\'t contain \\ / : * ? " < > |')
  if (/^\.+$/.test(name)) return t("A file name can't be only dots.")
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(name)) return t("Windows reserves the name {name}.", { name: name.split(".")[0] })
  return null
}

export function explain(e: unknown): string {
  const m = String((e as Error)?.message ?? e).replace(/^Error: /, "")
  if (m.startsWith("ENOENT")) return t("it no longer exists")
  if (m.startsWith("EACCES") || m.startsWith("EPERM")) return t("access was refused")
  if (m.startsWith("ENOTDIR")) return t("that is not a folder")
  if (m.startsWith("EISDIR")) return t("that is a folder")
  if (m.startsWith("EEXIST")) return t("a file with that name already exists")
  if (m.startsWith("ENOSPC")) return t("the disk is full")
  if (m.startsWith("EBUSY")) return t("another program is using it")
  if (m.startsWith("EENCODING")) return t("it isn't UTF-8 text, and saving it here would damage it")
  return m
}
