// The source editor. One CodeMirror view lives for the whole session, so hiding the column keeps the undo history.
import { defaultKeymap, history, historyKeymap, isolateHistory, indentLess, indentMore } from "@codemirror/commands"
import { markdown, markdownLanguage } from "@codemirror/lang-markdown"
import { yamlFrontmatter } from "@codemirror/lang-yaml"
import { HighlightStyle, indentUnit, syntaxHighlighting } from "@codemirror/language"
import { findNext, findPrevious, openSearchPanel, search, closeSearchPanel } from "@codemirror/search"
import { Compartment, EditorState, Transaction } from "@codemirror/state"
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from "@codemirror/view"
import { tags as tag } from "@lezer/highlight"
import { findPanel, showReplace } from "@/components/find-panel"
import { t } from "@/lib/i18n"
import { type Edit, makeLink, toggleMark } from "@/lib/format"

const theme = EditorView.theme({
  "&": { height: "100%", fontSize: "13.5px", backgroundColor: "var(--background)", color: "var(--foreground)" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--md-mono)", lineHeight: "1.6" },
  ".cm-content": { padding: "10px 0", caretColor: "var(--foreground)" },
  ".cm-line": { padding: "0 14px 0 10px" },
  ".cm-gutters": { backgroundColor: "var(--background)", color: "var(--muted-foreground)", border: "none" },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 6px 0 14px", fontSize: "12px", opacity: "0.7" },
  ".cm-activeLine": { backgroundColor: "color-mix(in oklab, var(--highlight) 12%, transparent)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--foreground)" },
  ".cm-panels": { backgroundColor: "transparent", color: "inherit", zIndex: "5" },
  ".cm-panels-top": { border: "none" },
  ".cm-searchMatch": { backgroundColor: "color-mix(in oklab, var(--highlight) 35%, transparent)", borderRadius: "2px" },
  ".cm-searchMatch-selected": { backgroundColor: "var(--highlight)" },
  ".cm-searchMatch-selected, .cm-searchMatch-selected *": { color: "var(--highlight-foreground)" },
  ".cm-cursor": { borderLeftColor: "var(--foreground)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "color-mix(in oklab, var(--foreground) 18%, transparent)",
  },
})
const muted = "var(--muted-foreground)"
const highlight = HighlightStyle.define([
  { tag: tag.heading, fontWeight: "650" },
  { tag: tag.strong, fontWeight: "650" },
  { tag: tag.emphasis, fontStyle: "italic" },
  { tag: tag.strikethrough, textDecoration: "line-through" },
  { tag: tag.link, textDecoration: "underline", textUnderlineOffset: "3px" },
  { tag: [tag.url, tag.quote, tag.comment, tag.meta, tag.processingInstruction, tag.contentSeparator, tag.tagName, tag.attributeName, tag.angleBracket], color: muted },
  { tag: [tag.propertyName, tag.definition(tag.propertyName)], color: muted },
])

const wrapping = new Compartment()
let wrapOn = true
let onEdit: (text: string) => void = () => {}
let onScroll: (fraction: number) => void = () => {}
let onImage: (image: File) => void = () => {}

function apply(v: EditorView, { changes, anchor, head }: Edit) {
  // Its own step for undo, apart from what was typed just before.
  v.dispatch({ changes, selection: { anchor, head }, scrollIntoView: true, userEvent: "input", annotations: isolateHistory.of("full") })
  return true
}
const mark = (size: 1 | 2) => (v: EditorView) => {
  const { from, to } = v.state.selection.main
  return apply(v, toggleMark(v.state.doc.toString(), from, to, size))
}
const link = (v: EditorView) => {
  const { from, to } = v.state.selection.main
  return apply(v, makeLink(v.state.doc.toString(), from, to))
}

const extensions = () => [
  lineNumbers(),
  history(),
  drawSelection(),
  highlightActiveLine(),
  highlightActiveLineGutter(),
  indentUnit.of("  "),
  EditorState.tabSize.of(2),
  yamlFrontmatter({ content: markdown({ base: markdownLanguage }) }), // its keymap continues lists on Enter
  syntaxHighlighting(highlight),
  theme,
  EditorView.contentAttributes.of(() => ({ "aria-label": t("Markdown source") })),
  wrapping.of(wrapOn ? EditorView.lineWrapping : []),
  search({ top: true, literal: true, createPanel: findPanel }),
  EditorView.domEventHandlers({
    paste(e) {
      // Text wins: a copy from a document or a spreadsheet often carries a picture of itself too.
      const image = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"))
      if (!image || e.clipboardData!.getData("text/plain")) return false
      e.preventDefault()
      onImage(image)
      return true
    },
  }),
  keymap.of([
    { key: "Mod-b", run: mark(2) },
    { key: "Mod-i", run: mark(1) },
    { key: "Mod-k", run: link },
    { key: "F3", run: findNext, shift: findPrevious, preventDefault: true },
    { key: "Escape", run: closeSearchPanel },
    {
      key: "Tab",
      run: (v) => {
        if (v.state.selection.ranges.some((r) => !r.empty)) return indentMore(v)
        v.dispatch(v.state.replaceSelection("  "), { scrollIntoView: true, userEvent: "input" })
        return true
      },
      shift: indentLess,
    },
    ...defaultKeymap,
    ...historyKeymap,
  ]),
  EditorView.updateListener.of((u) => {
    if (u.docChanged && !u.transactions.some((tr) => tr.annotation(Transaction.remote))) onEdit(u.state.doc.toString())
  }),
]

const create = (text: string) => EditorState.create({ doc: text, extensions: extensions() })
const view = new EditorView({ state: create("") })
const scroller = view.scrollDOM
let scrollTop = 0
scroller.addEventListener("scroll", () => {
  if (!scroller.isConnected) return
  scrollTop = scroller.scrollTop
  onScroll(scrollTop / Math.max(1, scroller.scrollHeight - scroller.clientHeight))
})

/** Undo history and cursor per file, so they survive switching files. */
const kept = new Map<string, { state: EditorState; top: number }>()
let current: string | null = null

export const editor = {
  bind(handlers: { edit: typeof onEdit; scroll: typeof onScroll; image: typeof onImage }) {
    onEdit = handlers.edit
    onImage = handlers.image
    onScroll = handlers.scroll
  },
  mount(host: HTMLElement) {
    host.append(view.dom)
    view.requestMeasure()
    const top = scrollTop
    requestAnimationFrame(() => (scroller.scrollTop = top))
    return () => view.dom.remove()
  },
  show(key: string | null, text: string) {
    if (current != null) kept.set(current, { state: view.state, top: scrollTop })
    current = key
    const old = key == null ? undefined : kept.get(key)
    const reuse = old && old.state.doc.toString() === text ? old : null
    view.setState(reuse ? reuse.state : create(text))
    view.dispatch({ effects: wrapping.reconfigure(wrapOn ? EditorView.lineWrapping : []) })
    scrollTop = reuse?.top ?? 0
    scroller.scrollTop = scrollTop
  },
  /** A new file got its name: its undo history moves along. */
  rename(from: string, to: string) {
    const state = kept.get(from)
    kept.delete(from)
    kept.delete(to)
    if (current === from) current = to
    else if (state) kept.set(to, state)
  },
  /** New content for the file on screen; keeps the cursor, the scroll position and undo. */
  replace(text: string) {
    const top = scroller.scrollTop
    const { anchor, head } = view.state.selection.main
    view.dispatch({
      changes: { from: 0, to: view.state.doc.length, insert: text },
      selection: { anchor: Math.min(anchor, text.length), head: Math.min(head, text.length) },
      annotations: [Transaction.remote.of(true), isolateHistory.of("full")],
    })
    scroller.scrollTop = top
  },
  setWrap(on: boolean) {
    wrapOn = on
    view.dispatch({ effects: wrapping.reconfigure(on ? EditorView.lineWrapping : []) })
  },
  scrollTo(fraction: number) {
    scroller.scrollTop = fraction * (scroller.scrollHeight - scroller.clientHeight)
  },
  focus: () => view.focus(),
  /** The find bar and labels, in another language. */
  redraw: () => view.dispatch({}),
  /** Drops what is kept of a file, so that its next show starts afresh. */
  forget: (key: string) => void kept.delete(key),
  /** Opens the find bar, with the selected text in it. */
  find(replace: boolean) {
    showReplace(replace)
    openSearchPanel(view)
    const field = view.dom.querySelector<HTMLInputElement>("[main-field]")
    field?.focus() // not in the bar itself: it also appears when going back to a file that had it open
    field?.select()
  },
  bold: () => mark(2)(view),
  italic: () => mark(1)(view),
  link: () => link(view),
  /** Puts text in place of the selection, with the cursor after it. */
  insert(text: string) {
    const { from, to } = view.state.selection.main
    apply(view, { changes: [{ from, to, insert: text }], anchor: from + text.length, head: from + text.length })
  },
  goTo(pos: number) {
    const at = Math.min(pos, view.state.doc.length)
    view.dispatch({ selection: { anchor: at }, effects: EditorView.scrollIntoView(at, { y: "start" }) })
  },
}
