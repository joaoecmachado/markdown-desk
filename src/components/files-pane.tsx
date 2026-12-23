import { useState, type ReactNode } from "react"
import { ArrowUp, FilePlus, FileText, Folder, Pencil, RefreshCw } from "lucide-react"
import { Tip } from "@/components/tip"
import {
  Breadcrumb, BreadcrumbEllipsis, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { cn } from "@/lib/utils"
import { desk, newFileKeys, openDir, openFile, openPath, paths, reveal, setDialog, useDesk } from "@/store"

const has = (name: string, q: string) => name.toLowerCase().includes(q)

export function FilesPane() {
  const dir = useDesk((s) => s.dir)
  const { files, dirs } = useDesk((s) => s.listing)
  const cur = useDesk((s) => s.cur)
  const docs = useDesk((s) => s.docs)
  const [filter, setFilter] = useState("")
  const q = filter.trim().toLowerCase()
  const shownFiles = files.filter((n) => has(n, q))
  const shownDirs = dirs.filter((n) => has(n, q))
  const up = paths.parent(dir)

  return (
    <section aria-label="Files" className="flex h-full flex-col">
      <div className="flex items-center gap-0.5 px-2 pt-2">
        <span className="min-w-0 flex-1 truncate pl-1 font-medium" title={dir}>{paths.base(dir)}</span>
        <Tip label="Parent folder">
          <Button variant="ghost" size="icon-xs" aria-label="Parent folder" disabled={!up} onClick={() => up && openDir(up)}>
            <ArrowUp />
          </Button>
        </Tip>
        <Tip label="New file" keys={newFileKeys}>
          <Button variant="ghost" size="icon-xs" aria-label="New file" onClick={() => setDialog("new-file")}><FilePlus /></Button>
        </Tip>
        <Tip label="Refresh">
          <Button variant="ghost" size="icon-xs" aria-label="Refresh" onClick={() => openDir(dir)}><RefreshCw /></Button>
        </Tip>
      </div>
      <PathRow key={dir} dir={dir} />
      <div className="px-2 pb-1">
        <Input type="search" placeholder="Filter" aria-label="Filter files" spellCheck={false} className="h-8"
          value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      <ScrollArea className="min-h-0 flex-1 [&>[data-slot=scroll-area-viewport]>div]:block!">
        <div className="p-2 pt-1">
          <ul aria-label="Markdown files">
            {shownFiles.map((name) => {
              const path = paths.join(dir, name)
              const dirty = docs[paths.key(path)]?.draft != null
              return (
                <Row key={name} path={path} current={paths.same(path, cur)} icon={<FileText />} onOpen={() => openFile(path)}>
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  {dirty && <span className="size-2 shrink-0 rounded-full bg-foreground" role="img" aria-label="Unsaved changes" />}
                </Row>
              )
            })}
          </ul>
          {!shownFiles.length && (
            <p className="px-2 py-1.5 text-muted-foreground">
              {q ? "No file matches the filter." : "No Markdown files in this folder."}
            </p>
          )}
          {shownDirs.length > 0 && (
            <>
              <h2 className="px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground">Folders</h2>
              <ul aria-label="Folders">
                {shownDirs.map((name) => {
                  const path = paths.join(dir, name)
                  return (
                    <Row key={name} path={path} icon={<Folder />} onOpen={() => { setFilter(""); openDir(path) }}>
                      <span className="min-w-0 flex-1 truncate">{name}</span>
                    </Row>
                  )
                })}
              </ul>
            </>
          )}
        </div>
      </ScrollArea>
    </section>
  )
}

function Row({ path, current, icon, onOpen, children }: {
  path: string; current?: boolean; icon: ReactNode; onOpen: () => void; children: ReactNode
}) {
  return (
    <li>
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <button
            type="button"
            title={path}
            aria-current={current || undefined}
            onClick={onOpen}
            className={cn(
              "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground",
              current && "bg-accent font-medium text-accent-foreground"
            )}
          >
            {icon}
            {children}
          </button>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={onOpen}>Open</ContextMenuItem>
          {!desk.web && <ContextMenuItem onSelect={() => reveal(path)}>Show in folder</ContextMenuItem>}
        </ContextMenuContent>
      </ContextMenu>
    </li>
  )
}

/** The folder path: click a part to go up, or edit it as text. */
function PathRow({ dir }: { dir: string }) {
  const [editing, setEditing] = useState(false)
  const all = paths.ancestors(dir)
  const above = all.slice(0, -2)
  const tail = all.slice(-2)

  if (editing)
    return (
      <form
        className="flex gap-1 px-2 py-1.5"
        onSubmit={async (e) => {
          e.preventDefault()
          const typed = String(new FormData(e.currentTarget).get("path"))
          if (await openPath(typed)) setEditing(false)
        }}
      >
        <Input name="path" autoFocus defaultValue={dir} aria-label="Folder path" spellCheck={false}
          className="h-7 px-2 font-mono text-xs md:text-xs"
          onFocus={(e) => e.target.select()} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} />
        <Button type="submit" size="xs" variant="outline" className="h-7">Go</Button>
      </form>
    )
  return (
    <div className="flex items-center gap-1 py-1.5 pr-2 pl-3">
      <Breadcrumb className="min-w-0 flex-1" aria-label="Folder path">
        <BreadcrumbList className="flex-nowrap gap-1 text-xs sm:gap-1">
          {above.length > 0 && (
            <>
              <BreadcrumbItem>
                <DropdownMenu>
                  <DropdownMenuTrigger aria-label="Folders above" className="rounded-sm hover:text-foreground">
                    <BreadcrumbEllipsis className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start">
                    {above.map((p) => (
                      <DropdownMenuItem key={p} onSelect={() => openDir(p)}>{paths.base(p)}</DropdownMenuItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </>
          )}
          {tail.length > 1 && (
            <>
              <BreadcrumbItem className="min-w-0">
                <BreadcrumbLink asChild>
                  <button type="button" className="truncate" title={tail[0]} onClick={() => openDir(tail[0])}>{paths.base(tail[0])}</button>
                </BreadcrumbLink>
              </BreadcrumbItem>
              <BreadcrumbSeparator />
            </>
          )}
          <BreadcrumbItem className="min-w-0">
            <BreadcrumbPage className="truncate" title={dir}>{paths.base(dir)}</BreadcrumbPage>
          </BreadcrumbItem>
        </BreadcrumbList>
      </Breadcrumb>
      {!desk.web && (
        <Tip label="Type a path">
          <Button variant="ghost" size="icon-xs" aria-label="Type a path" onClick={() => setEditing(true)}><Pencil /></Button>
        </Tip>
      )}
    </div>
  )
}
