// :tada: and the other names GitHub knows. Loaded with the first one.
let names: Promise<Record<string, string>> | undefined
let known: Record<string, string> | undefined
const load = () => (names ??= import("gemoji").then((m) => (known = m.nameToEmoji)))
const CODE = /:([a-z0-9_+-]+):/g

const swap = (nodes: Text[], map: Record<string, string>) => {
  for (const n of nodes) n.data = n.data.replace(CODE, (all, name) => (Object.hasOwn(map, name) ? map[name] : all))
}
/** Replaces the names in the text, but not in code or formulas. */
export function emoji(root: HTMLElement) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  for (let n = walk.nextNode() as Text | null; n; n = walk.nextNode() as Text | null)
    if (/:[a-z0-9_+-]+:/.test(n.data) && !n.parentElement!.closest("code, pre, .math")) nodes.push(n)
  if (!nodes.length) return
  if (known) return swap(nodes, known)
  return load().then((map) => swap(nodes, map), () => void (names = undefined))
}
