import { useMemo } from "react"
import NumberFlow from "@number-flow/react"
import { countLines, countWords } from "@/lib/text"
import { dirtyDocs, docOf, useDesk } from "@/store"

export function StatusBar() {
  const doc = useDesk((s) => docOf(s))
  const place = useDesk((s) => s.cur ?? s.dir)
  const unsaved = useDesk((s) => dirtyDocs(s).length)
  const text = doc ? (doc.draft ?? doc.text) : null
  const [words, lines] = useMemo(() => (text == null ? [0, 0] : [countWords(text), countLines(text)]), [text])

  return (
    <footer className="flex h-7 shrink-0 items-center gap-4 border-t px-4 text-xs text-muted-foreground tabular-nums">
      <span className="min-w-0 flex-1 truncate" title={place}>{place}</span>
      {unsaved > 0 && <span>{unsaved} unsaved</span>}
      {doc && (
        <>
          <span><NumberFlow value={words} suffix={words === 1 ? " word" : " words"} /></span>
          <span><NumberFlow value={lines} suffix={lines === 1 ? " line" : " lines"} /></span>
          <span title="Line endings, kept as they are in the file">{doc.crlf ? "CRLF" : "LF"}</span>
        </>
      )}
    </footer>
  )
}
