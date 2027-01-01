import { useEffect, useLayoutEffect, useRef } from "react"
import type { GroupImperativeHandle } from "react-resizable-panels"
import { FilesPane } from "@/components/files-pane"
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable"
import { editor } from "@/editor"
import { t } from "@/lib/i18n"
import { preview } from "@/preview"
import { clearAnchor, DEFAULT_LAYOUT, docOf, onEdit, pasteImage, paths, setLayout, useDesk } from "@/store"

/* ---------- Proportional scroll sync. The side that moved first leads until it rests. ---------- */
let leader = ""
let rest: ReturnType<typeof setTimeout> | undefined
let previewScroller: HTMLElement | null = null
function lead(who: "source" | "preview" | "both") {
  leader = who
  clearTimeout(rest)
  rest = setTimeout(() => (leader = ""), 140)
}
function syncFrom(who: "source" | "preview", fraction: number) {
  if (leader && leader !== who) return
  lead(who)
  if (who === "preview") editor.scrollTo(fraction)
  else if (previewScroller) previewScroller.scrollTop = fraction * (previewScroller.scrollHeight - previewScroller.clientHeight)
}
editor.bind({ edit: onEdit, scroll: (f) => syncFrom("source", f), image: pasteImage })
/** Takes both columns to a heading, without one pulling the other along. */
export function showHeading(n: number, pos: number) {
  lead("both")
  editor.goTo(pos)
  preview.goToHeading(n)
}

export function Columns() {
  const { filesW, srcF, hidden } = useDesk((s) => s.layout)
  const group = useRef<GroupImperativeHandle>(null)
  const box = useRef<HTMLDivElement>(null)
  const files = !hidden.includes("files")
  const source = !hidden.includes("source")
  const prev = !hidden.includes("preview")
  const visible = hidden.join()

  const apply = () => {
    const { filesW, srcF } = useDesk.getState().layout
    const width = box.current?.clientWidth || 1
    const f = !files ? 0 : source || prev ? Math.min((filesW / width) * 100, 60) : 100
    const layout: Record<string, number> = {}
    if (files) layout.files = f
    if (source) layout.source = (100 - f) * (prev ? srcF : 1)
    if (prev) layout.preview = (100 - f) * (source ? 1 - srcF : 1)
    // Just after a column is toggled the group still has the old set of panels and would reject this.
    const known = Object.keys(group.current?.getLayout() ?? {})
    if (known.length === Object.keys(layout).length && known.every((id) => id in layout)) group.current!.setLayout(layout)
  }
  // Showing or hiding a column gives the others their saved widths back.
  useLayoutEffect(() => {
    apply()
    const frame = requestAnimationFrame(apply)
    return () => cancelAnimationFrame(frame)
  }, [visible])
  // The files column keeps its width in pixels when the window is resized.
  const latest = useRef(apply)
  latest.current = apply
  useLayoutEffect(() => {
    const seen = new ResizeObserver(() => latest.current())
    seen.observe(box.current!)
    return () => seen.disconnect()
  }, [])

  const reset = (patch: Partial<typeof DEFAULT_LAYOUT>) => {
    setLayout(patch)
    apply()
  }

  return (
    <ResizablePanelGroup
      className="min-h-0 flex-1"
      groupRef={group}
      elementRef={box}
      onLayoutChanged={(l, meta) => {
        if (!meta.isUserInteraction) return
        const patch: Partial<typeof DEFAULT_LAYOUT> = {}
        if (l.files != null && (source || prev)) patch.filesW = Math.round((l.files / 100) * box.current!.clientWidth)
        if (l.source != null && l.preview != null) patch.srcF = +(l.source / (l.source + l.preview)).toFixed(3)
        setLayout(patch)
      }}
    >
      {files && (
        <ResizablePanel id="files" defaultSize={`${filesW}px`} minSize="160px">
          <FilesPane />
        </ResizablePanel>
      )}
      {files && (source || prev) && (
        <ResizableHandle className="z-10 after:w-2" id="split-files" aria-label={t("Resize the files column")} disableDoubleClick
          onDoubleClick={() => reset({ filesW: DEFAULT_LAYOUT.filesW })} />
      )}
      {source && (
        <ResizablePanel id="source" defaultSize={`${srcF * 75}%`} minSize="180px">
          <SourcePane />
        </ResizablePanel>
      )}
      {source && prev && (
        <ResizableHandle className="z-10 after:w-2" id="split-preview" aria-label={t("Resize the source and preview columns")} disableDoubleClick
          onDoubleClick={() => reset({ srcF: DEFAULT_LAYOUT.srcF })} />
      )}
      {prev && (
        <ResizablePanel id="preview" defaultSize={`${(1 - srcF) * 75}%`} minSize="180px">
          <PreviewPane />
        </ResizablePanel>
      )}
    </ResizablePanelGroup>
  )
}

function NoFile() {
  return (
    <p className="absolute inset-0 z-10 grid place-items-center bg-background p-6 text-center text-muted-foreground">
      {t("No file open. Pick one in the Files column.")}
    </p>
  )
}

function SourcePane() {
  const none = useDesk((s) => s.cur == null)
  const host = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => editor.mount(host.current!), [])
  return (
    <section aria-label={t("Source")} className="relative h-full">
      <div ref={host} className="h-full" inert={none} />
      {none && <NoFile />}
    </section>
  )
}

function PreviewPane() {
  const cur = useDesk((s) => s.cur)
  const text = useDesk((s) => {
    const d = docOf(s)
    return d ? (d.draft ?? d.text) : ""
  })
  const language = useDesk((s) => s.language) // the preview has words of its own, such as Tip
  const anchor = useDesk((s) => s.anchor)
  const scroller = useRef<HTMLElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const drawn = useRef<string | null>(null)

  useLayoutEffect(() => {
    previewScroller = scroller.current
    const off = preview.mount(host.current!)
    return () => {
      previewScroller = null
      off()
    }
  }, [])
  useEffect(() => {
    const draw = () => preview.render(text, cur ? (paths.parent(cur) ?? "") : "")
    if (drawn.current !== cur) {
      drawn.current = cur
      draw()
      scroller.current!.scrollTop = 0
      return
    }
    const timer = setTimeout(draw, 120)
    return () => clearTimeout(timer)
  }, [cur, text, language])
  useEffect(() => {
    if (!anchor) return
    lead("preview") // the source's own reset to the top may still be on its way
    preview.goTo(anchor)
    clearAnchor()
  }, [cur, anchor])

  return (
    <section
      ref={scroller}
      aria-label={t("Preview")}
      tabIndex={0}
      className="relative h-full overflow-auto outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset"
      onScroll={(e) => {
        const el = e.currentTarget
        syncFrom("preview", el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight))
      }}
    >
      <div ref={host} />
      {cur == null && <NoFile />}
    </section>
  )
}
