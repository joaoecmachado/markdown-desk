import { useSyncExternalStore } from "react"
import { CircleHelp, FilePenLine, House, Search, Settings, WrapText } from "lucide-react"
import { AppMenu } from "@/components/app-menu"
import { DocumentMenu } from "@/components/document-menu"
import { Logo } from "@/components/logo"
import { HelpItems, SettingItems } from "@/components/setting-items"
import { Tip } from "@/components/tip"
import { Button } from "@/components/ui/button"
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { WindowButtons } from "@/components/window-buttons"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { t } from "@/lib/i18n"
import {
  closeFolder, COLUMNS, desk, docOf, isDirty, mac, mod, newBlank, paths, saveFile, setDialog, toggleColumn, toggleWrap, useDesk, type Column,
} from "@/store"

const NAMES = { files: "Files", source: "Source", preview: "Preview" } as const satisfies Record<Column, string>
const COLUMN = { files: "Files column", source: "Source column", preview: "Preview column" } as const satisfies Record<Column, string>

const narrowWindow = matchMedia("(max-width: 1000px)")
const onNarrow = (fn: () => void) => {
  narrowWindow.addEventListener("change", fn)
  return () => narrowWindow.removeEventListener("change", fn)
}

export function TopBar() {
  const narrow = useSyncExternalStore(onNarrow, () => narrowWindow.matches)
  const cur = useDesk((s) => s.cur)
  const dir = useDesk((s) => s.dir)
  const dirty = useDesk((s) => isDirty(docOf(s)))
  const hidden = useDesk((s) => s.layout.hidden)
  const wrap = useDesk((s) => s.wrap)
  const home = !dir && !cur // nothing is open, so only what works without a file is shown
  const merged = narrow && !home // the buttons don't all fit beside the column switch, so most are entries of the ⋮ menu
  const shown = COLUMNS.filter((c) => !hidden.includes(c))

  // The column switch is in the middle of the window, and moves left only when the buttons need the room.
  return (
    <header data-title-bar={desk.window ? "" : undefined} className="relative grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)] items-center gap-3 border-b px-3">
      <div className="flex min-w-0 items-center gap-2">
        {desk.getMenu && <AppMenu />}
        <Logo line={2} className="ml-1 w-5 shrink-0 max-[800px]:hidden" />
        {(dir || cur) && (
          <Tip label={t(dir ? "Close folder" : "Home screen")}>
            <Button variant="ghost" size="icon-sm" aria-label={t(dir ? "Close folder" : "Home screen")} onClick={closeFolder}>
              <House />
            </Button>
          </Tip>
        )}
        <div className="flex min-w-0 flex-1 items-center gap-2 pl-1">
          <h1 className="truncate font-medium" title={cur ?? undefined}>
            {cur ? paths.base(cur) : "Markdown Desk"}
          </h1>
          {dirty && <span className="size-2 shrink-0 rounded-full bg-foreground" role="img" aria-label={t("Unsaved changes")} />}
        </div>
      </div>
      {home ? <span /> : (
        <ToggleGroup
          type="multiple"
          variant="outline"
          size="sm"
          aria-label={t("Columns shown")}
          value={shown}
          onValueChange={(next) => {
            const changed = COLUMNS.find((c) => next.includes(c) !== shown.includes(c))
            if (changed) toggleColumn(changed)
          }}
        >
          {COLUMNS.map((c, i) => (
            <ToggleGroupItem key={c} value={c} title={`${t(COLUMN[c])} (${mod}${i + 1})`}>
              {t(NAMES[c])}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      <div data-slot="actions" className="flex items-center justify-end gap-1">
        {!home && !merged && (
          <>
            <Tip label={t("New blank file")}>
              <Button variant="ghost" size="icon-sm" aria-label={t("New blank file")} onClick={newBlank}>
                <FilePenLine />
              </Button>
            </Tip>
            <Tip label={t("Quick open")} keys={mod + "P"}>
              <Button variant="ghost" size="icon-sm" aria-label={t("Quick open")} disabled={!dir} onClick={() => setDialog("quick-open")}>
                <Search />
              </Button>
            </Tip>
            <Tip label={t("Wrap long lines")} keys={mac ? "⌥Z" : "Alt+Z"}>
              {/* The span keeps the tooltip's data-state off the toggle, which uses the same attribute for on and off. */}
              <span>
                <Toggle size="sm" aria-label={t("Wrap long lines")} pressed={wrap} onPressedChange={toggleWrap}>
                  <WrapText />
                </Toggle>
              </span>
            </Tip>
          </>
        )}
        {!home && <DocumentMenu merged={merged} />}
        {!merged && <><DropdownMenu>
          <Tip label={t("Settings")}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t("Settings")}>
                <Settings />
              </Button>
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent align="end">
            <SettingItems />
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <Tip label={t("Help and feedback")}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t("Help and feedback")}>
                <CircleHelp />
              </Button>
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent align="end">
            <HelpItems />
          </DropdownMenuContent>
        </DropdownMenu></>}
        {!home && (
          <Button size="sm" className="disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" disabled={!dirty} title={`${t("Save")} (${mod}S)`} onClick={() => saveFile()}>
            {t("Save")}
          </Button>
        )}
      </div>
      {desk.window && <WindowButtons win={desk.window} />}
    </header>
  )
}
