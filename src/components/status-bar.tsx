import { useMemo } from "react"
import NumberFlow from "@number-flow/react"
import { Button } from "@/components/ui/button"
import { languageTag, plural, t } from "@/lib/i18n"
import { countLines, countWords } from "@/lib/text"
import { desk, dirtyDocs, docOf, shownPath, useDesk } from "@/store"

export function StatusBar() {
  const doc = useDesk((s) => docOf(s))
  const place = useDesk((s) => s.cur ?? s.dir)
  const unsaved = useDesk((s) => dirtyDocs(s).length)
  const updateReady = useDesk((s) => s.updateReady)
  const text = doc ? (doc.draft ?? doc.text) : null
  const [words, lines] = useMemo(() => (text == null ? [0, 0] : [countWords(text), countLines(text)]), [text])

  return (
    <footer className="flex h-7 shrink-0 items-center gap-4 border-t px-4 text-xs text-muted-foreground tabular-nums">
      <span className="min-w-0 flex-1 truncate" title={shownPath(place)}>{shownPath(place)}</span>
      {updateReady && (
        <Button size="xs" title={t("Reloads the window with the new version")} onClick={() => desk.web?.update()}>
          {t("Update ready")}
        </Button>
      )}
      {unsaved > 0 && <span>{t("{n} unsaved", { n: unsaved })}</span>}
      {doc && (
        <>
          <span><NumberFlow value={words} locales={languageTag()} suffix={" " + plural(words, "word", "words")} /></span>
          <span><NumberFlow value={lines} locales={languageTag()} suffix={" " + plural(lines, "line", "lines")} /></span>
          <span title={t("Line endings, kept as they are in the file")}>{doc.crlf ? "CRLF" : "LF"}</span>
        </>
      )}
    </footer>
  )
}
