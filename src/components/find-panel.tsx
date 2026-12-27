import { useEffect, useRef, useState } from "react"
import { closeSearchPanel, findNext, findPrevious, getSearchQuery, replaceAll, replaceNext, SearchQuery, setSearchQuery } from "@codemirror/search"
import type { EditorView, Panel } from "@codemirror/view"
import { ArrowDown, ArrowUp, CaseSensitive, ChevronDown, ChevronRight, X } from "lucide-react"
import { flushSync } from "react-dom"
import { createRoot } from "react-dom/client"
import { Tip } from "@/components/tip"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Toggle } from "@/components/ui/toggle"
import { TooltipProvider } from "@/components/ui/tooltip"
import { t } from "@/lib/i18n"

let withReplace = false
let rerender: (() => void) | null = null
export function showReplace(on: boolean) {
  withReplace = on
  if (rerender) flushSync(rerender)
}

const CAP = 1000
/** How many matches there are, and which one is selected. */
function count(view: EditorView) {
  const query = getSearchQuery(view.state)
  if (!query.search) return ""
  const { from, to } = view.state.selection.main
  let n = 0
  let at = 0
  for (const cursor = query.getCursor(view.state) as Iterator<{ from: number; to: number }>; n <= CAP; ) {
    const { value, done } = cursor.next()
    if (done) break
    n++
    if (value.from === from && value.to === to) at = n
  }
  if (!n) return t("No match")
  const all = n > CAP ? `${CAP}+` : String(n)
  return at ? t("{at} of {all}", { at, all }) : t("{all} found", { all })
}

function FindBar({ view }: { view: EditorView }) {
  const query = getSearchQuery(view.state)
  const [text, setText] = useState(query.search)
  const [replace, setReplace] = useState(query.replace)
  const find = useRef<HTMLInputElement>(null)
  // The selection becomes the search text when the bar is asked for again.
  useEffect(() => setText(query.search), [query.search])

  const search = (patch: { search?: string; replace?: string; caseSensitive?: boolean }) => {
    const next = new SearchQuery({ search: text, replace, caseSensitive: query.caseSensitive, literal: true, ...patch })
    view.dispatch({ effects: setSearchQuery.of(next) })
    if (patch.replace != null || !next.search) return
    // Go to the first match from here on, so that typing more letters stays at the same one.
    const cursor = (from: number) => (next.getCursor(view.state, from) as Iterator<{ from: number; to: number }>).next()
    let hit = cursor(view.state.selection.main.from)
    if (hit.done) hit = cursor(0)
    if (!hit.done) view.dispatch({ selection: { anchor: hit.value.from, head: hit.value.to }, scrollIntoView: true })
  }
  const status = count(view)
  const none = !text || status === t("No match")
  return (
    <div
      role="search"
      aria-label={t("Find in this file")}
      className="flex gap-1 border-b bg-background p-2 font-sans text-sm text-foreground"
      onKeyDown={(e) => {
        if (e.key !== "Escape" && e.key !== "F3") return
        e.preventDefault()
        if (e.key === "F3") (e.shiftKey ? findPrevious : findNext)(view)
        else {
          closeSearchPanel(view)
          view.focus()
        }
      }}
    >
      <Tip label={t(withReplace ? "Hide replace" : "Show replace")}>
        <Button variant="ghost" size="icon-sm" className="w-6" aria-label={t(withReplace ? "Hide replace" : "Show replace")} aria-expanded={withReplace} onClick={() => showReplace(!withReplace)}>
          {withReplace ? <ChevronDown /> : <ChevronRight />}
        </Button>
      </Tip>
      <div className="grid min-w-0 flex-1 gap-2">
        <div className="flex flex-wrap items-center gap-1">
          <Input ref={find} main-field="true" className="h-8 min-w-24 flex-1 basis-24" placeholder={t("Find")} aria-label={t("Find")} spellCheck={false} autoComplete="off" value={text}
            onChange={(e) => { setText(e.target.value); search({ search: e.target.value }) }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); (e.shiftKey ? findPrevious : findNext)(view) } }} />
          <span role="status" className="px-1 text-right text-xs text-muted-foreground tabular-nums">{status}</span>
          <div className="flex">
            <Tip label={t("Match case")}>
              <span>
                <Toggle size="sm" aria-label={t("Match case")} pressed={query.caseSensitive} onPressedChange={(on) => search({ caseSensitive: on })}><CaseSensitive /></Toggle>
              </span>
            </Tip>
            <Tip label={t("Previous match")} keys="Shift+F3">
              <Button variant="ghost" size="icon-sm" aria-label={t("Previous match")} disabled={none} onClick={() => findPrevious(view)}><ArrowUp /></Button>
            </Tip>
            <Tip label={t("Next match")} keys="F3">
              <Button variant="ghost" size="icon-sm" aria-label={t("Next match")} disabled={none} onClick={() => findNext(view)}><ArrowDown /></Button>
            </Tip>
            <Tip label={t("Close")} keys="Esc">
              <Button variant="ghost" size="icon-sm" aria-label={t("Close find")} onClick={() => { closeSearchPanel(view); view.focus() }}><X /></Button>
            </Tip>
          </div>
        </div>
        {withReplace && (
          <div className="flex flex-wrap items-center gap-1">
            <Input className="h-8 min-w-24 flex-1 basis-24" placeholder={t("Replace with")} aria-label={t("Replace with")} spellCheck={false} autoComplete="off" value={replace}
              onChange={(e) => { setReplace(e.target.value); search({ replace: e.target.value }) }}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); replaceNext(view) } }} />
            <Button variant="outline" size="sm" disabled={none} onClick={() => replaceNext(view)}>{t("Replace")}</Button>
            <Button variant="outline" size="sm" disabled={none} onClick={() => replaceAll(view)}>{t("Replace all")}</Button>
          </div>
        )}
      </div>
    </div>
  )
}

/** The bar above the source. CodeMirror opens and closes it. */
export function findPanel(view: EditorView): Panel {
  const dom = document.createElement("div")
  const root = createRoot(dom)
  const draw = () => root.render(<TooltipProvider delayDuration={400}><FindBar view={view} /></TooltipProvider>)
  return {
    dom,
    top: true,
    mount() {
      rerender = draw
      flushSync(draw) // the field is focused next
    },
    update: () => draw(),
    destroy() {
      if (rerender === draw) rerender = null
      queueMicrotask(() => root.unmount())
    },
  }
}
