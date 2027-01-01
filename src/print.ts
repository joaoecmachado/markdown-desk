// Printing and PDF: a copy of the preview on its own, in light colours, that only shows on paper (see index.css).
import { toast } from "sonner"
import { t } from "@/lib/i18n"
import { explain, MD } from "@/lib/text"
import { preview } from "@/preview"
import { desk, docOf, paths, reveal, useDesk } from "@/store"

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
let busy = false

async function onPaper(work: (name: string) => unknown) {
  const s = useDesk.getState()
  const doc = docOf(s)
  if (!doc || busy) return
  busy = true
  const host = Object.assign(document.createElement("div"), { id: "print" })
  const title = document.title
  try {
    // A web image that doesn't answer must not hold up the page.
    await Promise.race([preview.render(doc.draft ?? doc.text, paths.parent(doc.path) ?? ""), wait(5000)])
    host.attachShadow({ mode: "open" }).append(...preview.copy())
    document.body.append(host)
    await Promise.race([Promise.all([...host.shadowRoot!.querySelectorAll("img")].map((i) => i.decode().catch(() => {}))), wait(5000)])
    await Promise.race([document.fonts.ready, wait(5000)])
    const name = paths.base(doc.path).replace(MD, "")
    document.title = name // the browser suggests it as the file name
    await work(name)
  } finally {
    host.remove()
    if (document.title !== title) document.title = title
    busy = false
  }
}
export const print = () => onPaper(() => window.print())
export const savePdf = () =>
  onPaper(async (name) => {
    const file = name + ".pdf"
    try {
      const path = await desk.savePdf!(file, useDesk.getState().dir || undefined)
      if (path) toast.success(t("Saved {name}", { name: paths.base(path) }), { id: "saved", action: { label: t("Show in folder"), onClick: () => reveal(path) } })
    } catch (e) {
      toast.error(t("Couldn't save {name}: {why}.", { name: file, why: explain(e) }))
    }
  })
