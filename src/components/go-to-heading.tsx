import { useMemo } from "react"
import { showHeading } from "@/components/columns"
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { editor } from "@/editor"
import { t } from "@/lib/i18n"
import { headings } from "@/lib/headings"
import { docOf, setDialog, useDesk } from "@/store"

export function GoToHeading() {
  const open = useDesk((s) => s.dialog === "headings")
  return (
    <Dialog open={open} onOpenChange={(o) => !o && setDialog(null)}>
      <DialogContent className="top-[15%] translate-y-0 overflow-hidden p-0" showCloseButton={false}
        onCloseAutoFocus={(e) => { e.preventDefault(); editor.focus() }}>
        <DialogTitle className="sr-only">{t("Go to heading")}</DialogTitle>
        <DialogDescription className="sr-only">{t("The headings of this file. Pick one to go there.")}</DialogDescription>
        <Outline />
      </DialogContent>
    </Dialog>
  )
}

function Outline() {
  const text = useDesk((s) => { const d = docOf(s); return d ? (d.draft ?? d.text) : "" })
  const list = useMemo(() => headings(text), [text])
  const top = Math.min(...list.map((h) => h.level))
  return (
    <Command className="[&_[data-slot=command-input-wrapper]]:h-12">
      <CommandInput placeholder={t("Go to a heading in this file")} />
      <CommandList className="max-h-[60vh] p-1">
        <CommandEmpty>{list.length ? t("No heading matches.") : t("This file has no headings.")}</CommandEmpty>
        {list.map((h, i) => (
          <CommandItem key={i} value={`${h.text} ${i}`} onSelect={() => { setDialog(null); showHeading(i, h.pos) }}>
            <span className="truncate" style={{ paddingLeft: `${(h.level - top) * 16}px` }}>{h.text || t("Untitled heading")}</span>
          </CommandItem>
        ))}
      </CommandList>
    </Command>
  )
}
