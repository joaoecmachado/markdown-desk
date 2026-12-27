import { useMemo, useState, type ReactNode } from "react"
import { ArrowUp, FilePlus, FileText, Folder, FolderOpen, Pencil, RefreshCw } from "lucide-react"
import { Tip } from "@/components/tip"
import {
  Breadcrumb, BreadcrumbEllipsis, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator,
} from "@/components/ui/breadcrumb"
import { Button } from "@/components/ui/button"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { ScrollArea } from "@/components/ui/scroll-area"
import { t } from "@/lib/i18n"
import { cn } from "@/lib/utils"
import { desk, newFileKeys, openDir, openFile, openPath, paths, pickFolder, reopen, reveal, setDialog, showFolder, shownPath, untitledDocs, useDesk } from "@/store"

const has = (name: string, q: string) => name.toLowerCase().includes(q)

const Unsaved = () => <span className="size-2 shrink-0 rounded-full bg-foreground" role="img" aria-label={t("Unsaved changes")} />

/** Blank files that were never saved. They are in no folder, so they are listed above it. */
function NewFiles() {
  const docs = useDesk((s) => s.docs)
  const cur = useDesk((s) => s.cur)
  const list = useMemo(() => untitledDocs(useDesk.getState()), [docs, cur])
  if (!list.length) return null
  return (
    <>
      <h2 className="px-2 pt-1 pb-1 text-xs font-medium text-muted-foreground">{t("Not saved yet")}</h2>
      <ul aria-label={t("New files")} className="pb-2">
        {list.map((d) => (
          <Row key={d.path} path={d.path} current={paths.same(d.path, cur)} icon={<FileText />} isNew onOpen={() => openFile(d.path)}>
            <span className="min-w-0 flex-1 truncate">{d.path}</span>
            {d.draft != null && <Unsaved />}
          </Row>
        ))}
      </ul>
    </>
  )
}

export function FilesPane() {
  return useDesk((s) => s.dir) ? <OpenFolder /> : <NoFolder />
}

function NoFolder() {
  const last = useDesk((s) => s.reopen)
  return (
    <section aria-label={t("Files")} className="h-full overflow-auto p-2">
      <NewFiles />
      <div className="grid justify-items-start gap-2 px-2 pt-1 text-muted-foreground">
        <p>{t("No folder open.")}</p>
        {last && <Button size="sm" variant="outline" className="max-w-full" onClick={reopen}><span className="truncate">{t("Reopen {name}", { name: last })}</span></Button>}
        <Button size="sm" variant="outline" onClick={pickFolder}>{t("Open folder")}</Button>
      </div>
    </section>
  )
}

function OpenFolder() {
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
    <section aria-label={t("Files")} className="flex h-full flex-col">
      <div className="flex items-center gap-0.5 px-2 pt-2">
        <span className="min-w-0 flex-1 truncate pl-1 font-medium" title={shownPath(dir)}>{paths.base(shownPath(dir))}</span>
        <Tip label={t("Parent folder")}>
          <Button variant="ghost" size="icon-xs" aria-label={t("Parent folder")} disabled={!up} onClick={() => up && openDir(up)}>
            <ArrowUp />
          </Button>
        </Tip>
        <Tip label={t("New file in this folder")} keys={newFileKeys}>
          <Button variant="ghost" size="icon-xs" aria-label={t("New file in this folder")} onClick={() => setDialog("new-file")}><FilePlus /></Button>
        </Tip>
        <Tip label={t("Refresh")}>
          <Button variant="ghost" size="icon-xs" aria-label={t("Refresh")} onClick={() => openDir(dir)}><RefreshCw /></Button>
        </Tip>
      </div>
      {dir === desk.web?.loose ? <LooseHint /> : <PathRow key={dir} dir={dir} />}
      <div className="px-2 pb-1">
        <Input type="search" placeholder={t("Filter")} aria-label={t("Filter files")} spellCheck={false} className="h-8"
          value={filter} onChange={(e) => setFilter(e.target.value)} />
      </div>
      <ScrollArea className="min-h-0 flex-1 [&>[data-slot=scroll-area-viewport]>div]:block!">
        <div className="p-2 pt-1">
          <NewFiles />
          <ul aria-label={t("Markdown files")}>
            {shownFiles.map((name) => {
              const path = paths.join(dir, name)
              const dirty = docs[paths.key(path)]?.draft != null
              return (
                <Row key={name} path={path} current={paths.same(path, cur)} icon={<FileText />} onOpen={() => openFile(path)}>
                  <span className="min-w-0 flex-1 truncate">{name}</span>
                  {dirty && <Unsaved />}
                </Row>
              )
            })}
          </ul>
          {!shownFiles.length && (
            <p className="px-2 py-1.5 text-muted-foreground">
              {q ? t("No file matches the filter.") : t("No Markdown files in this folder.")}
            </p>
          )}
          {shownDirs.length > 0 && (
            <>
              <h2 className="px-2 pt-3 pb-1 text-xs font-medium text-muted-foreground">{t("Folders")}</h2>
              <ul aria-label={t("Folders")}>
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

/** The browser hands over a file without its folder. */
function LooseHint() {
  const inside = useDesk((s) => !!s.cur && paths.same(paths.parent(s.cur), s.dir))
  return (
    <div className="grid justify-items-start gap-2 px-3 pt-1 pb-3 text-muted-foreground">
      <p>{t("The browser opened the file without its folder.")}</p>
      {inside && <Button size="sm" variant="outline" onClick={showFolder}><FolderOpen />{t("Show its folder")}</Button>}
    </div>
  )
}

function Row({ path, current, icon, isNew, onOpen, children }: {
  path: string; current?: boolean; isNew?: boolean; icon: ReactNode; onOpen: () => void; children: ReactNode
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
              current && "bg-highlight/20 font-medium hover:bg-highlight/20"
            )}
          >
            {icon}
            {children}
          </button>
        </ContextMenuTrigger>
        <ContextMenuContent>
          <ContextMenuItem onSelect={onOpen}>{t("Open")}</ContextMenuItem>
          {!desk.web && !isNew && <ContextMenuItem onSelect={() => reveal(path)}>{t("Show in folder")}</ContextMenuItem>}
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
        <Input name="path" autoFocus defaultValue={dir} aria-label={t("Folder path")} spellCheck={false}
          className="h-7 px-2 font-mono text-xs md:text-xs"
          onFocus={(e) => e.target.select()} onKeyDown={(e) => e.key === "Escape" && setEditing(false)} />
        <Button type="submit" size="xs" variant="outline" className="h-7">{t("Go")}</Button>
      </form>
    )
  return (
    <div className="flex items-center gap-1 py-1.5 pr-2 pl-3">
      <Breadcrumb className="min-w-0 flex-1" aria-label={t("Folder path")}>
        <BreadcrumbList className="flex-nowrap gap-1 text-xs sm:gap-1">
          {above.length > 0 && (
            <>
              <BreadcrumbItem>
                <DropdownMenu>
                  <DropdownMenuTrigger aria-label={t("Folders above")} className="rounded-sm hover:text-foreground">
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
        <Tip label={t("Type a path")}>
          <Button variant="ghost" size="icon-xs" aria-label={t("Type a path")} onClick={() => setEditing(true)}><Pencil /></Button>
        </Tip>
      )}
    </div>
  )
}
