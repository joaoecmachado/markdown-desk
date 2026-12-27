import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { editor } from "@/editor"
import { t } from "@/lib/i18n"
import { createFile, setDialog, useDesk } from "@/store"

export function NewFileDialog() {
  const open = useDesk((s) => s.dialog === "new-file")
  const dir = useDesk((s) => s.dir)
  const [error, setError] = useState<string | null>(null)
  const close = () => {
    setError(null)
    setDialog(null)
  }
  return (
    <Dialog open={open} onOpenChange={(o) => !o && close()}>
      <DialogContent className="sm:max-w-md" onCloseAutoFocus={(e) => { e.preventDefault(); editor.focus() }}>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault()
            const problem = await createFile(String(new FormData(e.currentTarget).get("name")))
            if (problem) setError(problem)
            else close()
          }}
        >
          <DialogHeader>
            <DialogTitle>{t("New file")}</DialogTitle>
            <DialogDescription className="break-all">{t("In {folder}", { folder: dir })}</DialogDescription>
          </DialogHeader>
          <div className="grid gap-2">
            <Input name="name" autoFocus placeholder={t("new-note.md")} aria-label={t("File name")} spellCheck={false} autoComplete="off"
              aria-invalid={error != null} aria-describedby="new-file-error" onChange={() => setError(null)} />
            <p id="new-file-error" role="alert" className="min-h-5 text-destructive">{error}</p>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close}>{t("Cancel")}</Button>
            <Button type="submit">{t("Create")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
