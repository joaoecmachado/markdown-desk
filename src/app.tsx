import { useEffect, useMemo } from "react"
import { Columns } from "@/components/columns"
import { GoToHeading } from "@/components/go-to-heading"
import { Logo } from "@/components/logo"
import { NewFileDialog } from "@/components/new-file-dialog"
import { QuickOpen } from "@/components/quick-open"
import { Recent } from "@/components/recent"
import { StatusBar } from "@/components/status-bar"
import { TopBar } from "@/components/top-bar"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Kbd } from "@/components/ui/kbd"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { t } from "@/lib/i18n"
import { connect, dirtyDocs, goToFile, mod, newBlank, newFileKeys, pickFile, paths, pickFolder, reopen, start, useDesk } from "@/store"

let started = false

export function App() {
  const ready = useDesk((s) => s.ready)
  const theme = useDesk((s) => s.theme)
  useDesk((s) => s.language) // everything below is drawn again in the new language
  const empty = useDesk((s) => !s.dir && !s.cur)
  useEffect(() => {
    const off = connect()
    if (!started) start()
    started = true
    return off
  }, [])

  return (
    <TooltipProvider delayDuration={400}>
      {/* Clipped, so that nothing inside can scroll the whole window. */}
      <div className="relative flex h-full flex-col overflow-clip">
        <TopBar />
        {empty ? ready ? <Welcome /> : <div className="flex-1" /> : <Columns />}
        <StatusBar />
      </div>
      <NewFileDialog />
      <QuickOpen />
      <GoToHeading />
      <Toaster theme={theme} position="bottom-right" offset={{ bottom: 40, right: 16 }}
        containerAriaLabel={t("Notifications")} toastOptions={{ closeButtonAriaLabel: t("Close") }} />
    </TooltipProvider>
  )
}

function Welcome() {
  const last = useDesk((s) => s.reopen)
  const docs = useDesk((s) => s.docs)
  const unsaved = useMemo(() => dirtyDocs(useDesk.getState()), [docs])
  return (
    <div className="min-h-0 flex-1 overflow-y-auto">
    <Empty className="min-h-full">
      <EmptyHeader>
        <EmptyMedia>
          <Logo className="w-14" />
        </EmptyMedia>
        <EmptyTitle>{t("Open a folder to start")}</EmptyTitle>
        <EmptyDescription>
          {t("Markdown Desk lists the .md files in a folder, with the source and a live preview beside them. You can also drop a file or folder here, or start with a blank file.")}{" "}
          {t("Word, PDF and text files open as Markdown.")}
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent className="max-w-xl">
        <div className="flex flex-wrap justify-center gap-2">
          {last && <Button onClick={reopen}>{t("Reopen {name}", { name: last })}</Button>}
          <Button variant={last ? "outline" : "default"} onClick={pickFolder}>
            {t("Open folder")} {!last && <Kbd className="bg-primary-foreground/15 text-primary-foreground/80">{mod}O</Kbd>}
          </Button>
          <Button variant="outline" onClick={pickFile}>
            {t("Open file")}
          </Button>
          <Button variant="outline" onClick={newBlank}>
            {t("New file")} <Kbd>{newFileKeys}</Kbd>
          </Button>
        </div>
        {unsaved.length > 0 && (
          <section aria-label={t("Unsaved files")} className="mt-2 grid w-full max-w-sm gap-1">
            <h2 className="text-xs font-medium text-muted-foreground">{t("Unsaved files")}</h2>
            {unsaved.map((d) => (
              <Button key={d.path} variant="ghost" size="sm" title={d.path} className="min-w-0" onClick={() => goToFile(d.path)}>
                <span className="truncate">{paths.base(d.path)}</span>
                <span className="size-2 shrink-0 rounded-full bg-foreground" aria-hidden />
              </Button>
            ))}
          </section>
        )}
        <Recent />
      </EmptyContent>
    </Empty>
    </div>
  )
}
