import type { ReactNode } from "react"
import { FileText, Folder } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuTrigger } from "@/components/ui/context-menu"
import { t } from "@/lib/i18n"
import { clearRecent, desk, forgetRecent, openRecent, paths, reveal, useDesk } from "@/store"

/** What was opened before, newest first. */
export function Recent() {
  const { dirs, files } = useDesk((s) => s.recent)
  if (!dirs.length && !files.length) return null
  return (
    <div className="mt-4 grid w-full max-w-xl justify-items-center gap-2">
      <div className="flex w-full flex-wrap justify-center gap-x-6 gap-y-4 text-left">
        <List title={t("Recent folders")} icon={<Folder />} list={dirs} />
        <List title={t("Recent files")} icon={<FileText />} list={files} />
      </div>
      <Button variant="ghost" size="xs" className="text-muted-foreground" onClick={clearRecent}>{t("Clear recent")}</Button>
    </div>
  )
}

function List({ title, icon, list }: { title: string; icon: ReactNode; list: string[] }) {
  if (!list.length) return null
  return (
    <section aria-label={title} className="min-w-56 flex-1 basis-0">
      <h2 className="px-2 pb-1 text-xs font-medium text-muted-foreground">{title}</h2>
      <ul>
        {list.map((path) => {
          const up = paths.parent(path)
          return (
            <li key={path}>
              <ContextMenu>
                <ContextMenuTrigger asChild>
                  <button
                    type="button"
                    title={path}
                    onClick={() => openRecent(path)}
                    className="flex h-8 w-full items-center gap-2 rounded-md px-2 outline-none hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 [&_svg]:size-4 [&_svg]:shrink-0 [&_svg]:text-muted-foreground"
                  >
                    {icon}
                    <span className="min-w-0 truncate">{paths.base(path)}</span>
                    {up && up !== desk.web?.loose && (
                      <span className="ml-auto max-w-1/2 min-w-0 shrink-[2] truncate text-xs text-muted-foreground">{paths.base(up)}</span>
                    )}
                  </button>
                </ContextMenuTrigger>
                <ContextMenuContent>
                  <ContextMenuItem onSelect={() => openRecent(path)}>{t("Open")}</ContextMenuItem>
                  {!desk.web && <ContextMenuItem onSelect={() => reveal(path)}>{t("Show in folder")}</ContextMenuItem>}
                  <ContextMenuItem onSelect={() => forgetRecent(path)}>{t("Remove from list")}</ContextMenuItem>
                </ContextMenuContent>
              </ContextMenu>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
