import { EllipsisVertical, FileDown, Heading, Printer, Replace, Search, Undo2 } from "lucide-react"
import { Tip } from "@/components/tip"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuShortcut, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { t } from "@/lib/i18n"
import { desk, discardChanges, docOf, find, isDirty, mac, mod, setDialog, useDesk } from "@/store"
import { print, savePdf } from "@/print"

/** What can be done with the open file. */
export function DocumentMenu() {
  const none = useDesk((s) => s.cur == null)
  const dirty = useDesk((s) => isDirty(docOf(s)))
  // The menu gives the focus back to its button when it closes, so the find bar has to wait for that.
  const after = (fn: () => void) => () => setTimeout(fn, 0)
  return (
    <DropdownMenu modal={false}>
      <Tip label={t("This file")}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={t("This file")} disabled={none}><EllipsisVertical /></Button>
        </DropdownMenuTrigger>
      </Tip>
      <DropdownMenuContent align="end" className="min-w-60">
        <DropdownMenuItem onSelect={after(() => find(false))}><Search /> {t("Find")}<DropdownMenuShortcut className="tracking-normal">{mod}F</DropdownMenuShortcut></DropdownMenuItem>
        <DropdownMenuItem onSelect={after(() => find(true))}><Replace /> {t("Replace")}<DropdownMenuShortcut className="tracking-normal">{mac ? "⌥⌘F" : "Ctrl+H"}</DropdownMenuShortcut></DropdownMenuItem>
        <DropdownMenuItem onSelect={after(() => setDialog("headings"))}><Heading /> {t("Go to heading")}<DropdownMenuShortcut className="tracking-normal">{mod}G</DropdownMenuShortcut></DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={after(print)}><Printer /> {desk.savePdf ? t("Print") : t("Print or save as PDF")}</DropdownMenuItem>
        {desk.savePdf && <DropdownMenuItem onSelect={after(savePdf)}><FileDown /> {t("Save as PDF")}</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!dirty} onSelect={discardChanges}><Undo2 /> {t("Discard changes")}</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
