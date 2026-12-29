import { CircleHelp, EllipsisVertical, FileDown, FilePenLine, FolderSearch, Heading, Printer, Replace, Search, Settings, Undo2 } from "lucide-react"
import { HelpItems, SettingItems } from "@/components/setting-items"
import { Tip } from "@/components/tip"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuSeparator, DropdownMenuShortcut,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { t } from "@/lib/i18n"
import { desk, discardChanges, docOf, find, isDirty, mac, mod, newBlank, setDialog, toggleWrap, useDesk } from "@/store"
import { print, savePdf } from "@/print"

const SUB = "max-h-(--radix-dropdown-menu-content-available-height) overflow-y-auto"

/** What can be done with the open file. In a narrow window (merged) it also has the buttons that don't fit in the top bar. */
export function DocumentMenu({ merged }: { merged: boolean }) {
  const label = t(merged ? "More" : "This file")
  const dir = useDesk((s) => s.dir)
  const wrap = useDesk((s) => s.wrap)
  const none = useDesk((s) => s.cur == null)
  const dirty = useDesk((s) => isDirty(docOf(s)))
  // The menu gives the focus back to its button when it closes, so the find bar has to wait for that.
  const after = (fn: () => void) => () => setTimeout(fn, 0)
  return (
    <DropdownMenu modal={false}>
      <Tip label={label}>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={label} disabled={none && !merged}><EllipsisVertical /></Button>
        </DropdownMenuTrigger>
      </Tip>
      <DropdownMenuContent align="end" className="min-w-60">
        {merged && (
          <>
            <DropdownMenuItem onSelect={after(newBlank)}><FilePenLine /> {t("New blank file")}</DropdownMenuItem>
            <DropdownMenuItem disabled={!dir} onSelect={after(() => setDialog("quick-open"))}><FolderSearch /> {t("Quick open")}<DropdownMenuShortcut className="tracking-normal">{mod}P</DropdownMenuShortcut></DropdownMenuItem>
            <DropdownMenuSeparator />
          </>
        )}
        <DropdownMenuItem disabled={none} onSelect={after(() => find(false))}><Search /> {t("Find")}<DropdownMenuShortcut className="tracking-normal">{mod}F</DropdownMenuShortcut></DropdownMenuItem>
        <DropdownMenuItem disabled={none} onSelect={after(() => find(true))}><Replace /> {t("Replace")}<DropdownMenuShortcut className="tracking-normal">{mac ? "⌥⌘F" : "Ctrl+H"}</DropdownMenuShortcut></DropdownMenuItem>
        <DropdownMenuItem disabled={none} onSelect={after(() => setDialog("headings"))}><Heading /> {t("Go to heading")}<DropdownMenuShortcut className="tracking-normal">{mod}G</DropdownMenuShortcut></DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={none} onSelect={after(print)}><Printer /> {desk.savePdf ? t("Print") : t("Print or save as PDF")}</DropdownMenuItem>
        {desk.savePdf && <DropdownMenuItem disabled={none} onSelect={after(savePdf)}><FileDown /> {t("Save as PDF")}</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem disabled={!dirty} onSelect={discardChanges}><Undo2 /> {t("Discard changes")}</DropdownMenuItem>
        {merged && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuCheckboxItem checked={wrap} onCheckedChange={toggleWrap}>{t("Wrap long lines")}<DropdownMenuShortcut className="tracking-normal">{mac ? "⌥Z" : "Alt+Z"}</DropdownMenuShortcut></DropdownMenuCheckboxItem>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger><Settings /> {t("Settings")}</DropdownMenuSubTrigger>
              <DropdownMenuPortal><DropdownMenuSubContent className={SUB}><SettingItems /></DropdownMenuSubContent></DropdownMenuPortal>
            </DropdownMenuSub>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger><CircleHelp /> {t("Help and feedback")}</DropdownMenuSubTrigger>
              <DropdownMenuPortal><DropdownMenuSubContent className={SUB}><HelpItems /></DropdownMenuSubContent></DropdownMenuPortal>
            </DropdownMenuSub>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
