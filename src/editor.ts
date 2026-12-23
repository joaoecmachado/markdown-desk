// The source editor. One CodeMirror view lives for the whole session, so hiding the column keeps the undo history.
import { defaultKeymap, history, historyKeymap, indentLess, indentMore } from "@codemirror/commands"
import { markdown, markdownLanguage } from "@codemirror/lang-markdown"
import { yamlFrontmatter } from "@codemirror/lang-yaml"
import { HighlightStyle, indentUnit, syntaxHighlighting } from "@codemirror/language"
import { Compartment, EditorState, Transaction } from "@codemirror/state"
import { drawSelection, EditorView, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers } from "@codemirror/view"
import { tags as t } from "@lezer/highlight"

const theme = EditorView.theme({
  "&": { height: "100%", fontSize: "13.5px", backgroundColor: "var(--background)", color: "var(--foreground)" },
  "&.cm-focused": { outline: "none" },
  ".cm-scroller": { fontFamily: "var(--md-mono)", lineHeight: "1.6" },
  ".cm-content": { padding: "10px 0", caretColor: "var(--foreground)" },
  ".cm-line": { padding: "0 14px 0 10px" },
  ".cm-gutters": { backgroundColor: "var(--background)", color: "var(--muted-foreground)", border: "none" },
  ".cm-lineNumbers .cm-gutterElement": { padding: "0 6px 0 14px", fontSize: "12px", opacity: "0.7" },
  ".cm-activeLine": { backgroundColor: "color-mix(in oklab, var(--muted) 60%, transparent)" },
  ".cm-activeLineGutter": { backgroundColor: "transparent", color: "var(--foreground)" },
  ".cm-cursor": { borderLeftColor: "var(--foreground)" },
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, .cm-selectionBackground": {
    backgroundColor: "color-mix(in oklab, var(--foreground) 18%, transparent)",
  },
})
const muted = "var(--muted-foreground)"
const highlight = HighlightStyle.define([
  { tag: t.heading, fontWeight: "650" },
  { tag: t.strong, fontWeight: "650" },
  { tag: t.emphasis, fontStyle: "italic" },
  { tag: t.strikethrough, textDecoration: "line-through" },
  { tag: t.link, textDecoration: "underline", textUnderlineOffset: "3px" },
  { tag: [t.url, t.quote, t.comment, t.meta, t.processingInstruction, t.contentSeparator, t.tagName, t.attributeName, t.angleBracket], color: muted },
  { tag: [t.propertyName, t.definition(t.propertyName)], color: muted },
])

const wrapping = new Compartment()
let wrapOn = true
let onEdit: (text: string) => void = () => {}
let onScroll: (fraction: number) => void = () => {}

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
  EditorView.contentAttributes.of({ "aria-label": "Markdown source" }),
  wrapping.of(wrapOn ? EditorView.lineWrapping : []),
  keymap.of([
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
  bind(handlers: { edit: typeof onEdit; scroll: typeof onScroll }) {
    onEdit = handlers.edit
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
      annotations: Transaction.remote.of(true),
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
}
