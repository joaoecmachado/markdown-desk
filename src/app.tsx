import { useEffect } from "react"
import { FolderOpen } from "lucide-react"
import { Columns } from "@/components/columns"
import { NewFileDialog } from "@/components/new-file-dialog"
import { QuickOpen } from "@/components/quick-open"
import { StatusBar } from "@/components/status-bar"
import { TopBar } from "@/components/top-bar"
import { Button } from "@/components/ui/button"
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty"
import { Kbd } from "@/components/ui/kbd"
import { Toaster } from "@/components/ui/sonner"
import { TooltipProvider } from "@/components/ui/tooltip"
import { connect, mod, pickFile, pickFolder, start, useDesk } from "@/store"

let started = false

export function App() {
  const ready = useDesk((s) => s.ready)
  const empty = useDesk((s) => !s.dir)
  useEffect(() => {
    const off = connect()
    if (!started) start()
    started = true
    return off
  }, [])

  return (
    <TooltipProvider delayDuration={400}>
      <div className="flex h-full flex-col">
        <TopBar />
        {empty ? ready ? <Welcome /> : <div className="flex-1" /> : <Columns />}
        <StatusBar />
      </div>
      <NewFileDialog />
      <QuickOpen />
      <Toaster position="bottom-right" offset={{ bottom: 40, right: 16 }} />
    </TooltipProvider>
  )
}

function Welcome() {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <FolderOpen />
        </EmptyMedia>
        <EmptyTitle>Open a folder to start</EmptyTitle>
        <EmptyDescription>
          Markdown Desk lists the .md files in a folder, with the source and a live preview beside them. You can also
          drop a file or folder here.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <div className="flex gap-2">
          <Button onClick={pickFolder}>
            Open folder <Kbd className="bg-primary-foreground/15 text-primary-foreground/80">{mod}O</Kbd>
          </Button>
          <Button variant="outline" onClick={pickFile}>
            Open file
          </Button>
        </div>
      </EmptyContent>
    </Empty>
  )
}
