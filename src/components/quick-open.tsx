import { FileText } from "lucide-react"
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { editor } from "@/editor"
import { t } from "@/lib/i18n"
import { openFile, paths, setDialog, useDesk } from "@/store"

export function QuickOpen() {
  const open = useDesk((s) => s.dialog === "quick-open")
  const dir = useDesk((s) => s.dir)
  const files = useDesk((s) => s.listing.files)
  return (
    <Dialog open={open} onOpenChange={(o) => !o && setDialog(null)}>
      <DialogContent className="top-[15%] translate-y-0 overflow-hidden p-0" showCloseButton={false}
        onCloseAutoFocus={(e) => { e.preventDefault(); editor.focus() }}>
        <DialogTitle className="sr-only">{t("Quick open")}</DialogTitle>
        <DialogDescription className="sr-only">{t("Find a Markdown file in this folder by name.")}</DialogDescription>
        <Command className="[&_[data-slot=command-input-wrapper]]:h-12">
          <CommandInput placeholder={t("Open a file in this folder")} />
          <CommandList className="p-1">
            <CommandEmpty>{t("No file matches.")}</CommandEmpty>
            {files.map((name) => (
              <CommandItem key={name} value={name} onSelect={() => { setDialog(null); openFile(paths.join(dir, name)) }}>
                <FileText /> {name}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </DialogContent>
    </Dialog>
  )
}
