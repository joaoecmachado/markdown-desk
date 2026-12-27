import { Bug, CircleHelp, FilePenLine, House, Lightbulb, Monitor, Moon, Search, Sparkles, Sun, WrapText } from "lucide-react"
import { DocumentMenu } from "@/components/document-menu"
import { Logo } from "@/components/logo"
import { Tip } from "@/components/tip"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Toggle } from "@/components/ui/toggle"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { appVersion, links } from "@/lib/links"
import type { ThemeMode } from "@/mdDesk"
import {
  closeFolder, COLUMNS, docOf, isDirty, mac, mod, newBlank, paths, saveFile, setDialog, setTheme, toggleColumn, toggleWrap, useDesk, type Column,
} from "@/store"

const NAMES: Record<Column, string> = { files: "Files", source: "Source", preview: "Preview" }

export function TopBar() {
  const cur = useDesk((s) => s.cur)
  const dir = useDesk((s) => s.dir)
  const dirty = useDesk((s) => isDirty(docOf(s)))
  const hidden = useDesk((s) => s.layout.hidden)
  const wrap = useDesk((s) => s.wrap)
  const theme = useDesk((s) => s.theme)
  const home = !dir && !cur // nothing is open, so only what works without a file is shown
  const shown = COLUMNS.filter((c) => !hidden.includes(c))

  // The column switch is in the middle of the window, and moves left only when the buttons need the room.
  return (
    <header className="grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)] items-center gap-3 border-b px-3">
      <div className="flex min-w-0 items-center gap-2">
        <Logo oneInk className="ml-1 w-5 shrink-0 max-[720px]:hidden" />
        {(dir || cur) && (
          <Tip label={dir ? "Close folder" : "Home screen"}>
            <Button variant="ghost" size="icon-sm" aria-label={dir ? "Close folder" : "Home screen"} onClick={closeFolder}>
              <House />
            </Button>
          </Tip>
        )}
        <div className="flex min-w-0 flex-1 items-center gap-2 pl-1">
          <h1 className="truncate font-medium" title={cur ?? undefined}>
            {cur ? paths.base(cur) : "Markdown Desk"}
          </h1>
          {dirty && <span className="size-2 shrink-0 rounded-full bg-foreground" role="img" aria-label="Unsaved changes" />}
        </div>
      </div>
      {home ? <span /> : (
        <ToggleGroup
          type="multiple"
          variant="outline"
          size="sm"
          aria-label="Columns shown"
          value={shown}
          onValueChange={(next) => {
            const changed = COLUMNS.find((c) => next.includes(c) !== shown.includes(c))
            if (changed) toggleColumn(changed)
          }}
        >
          {COLUMNS.map((c, i) => (
            <ToggleGroupItem key={c} value={c} title={`${NAMES[c]} column (${mod}${i + 1})`}>
              {NAMES[c]}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      )}
      <div data-slot="actions" className="flex items-center justify-end gap-1">
        {!home && (
          <>
            <Tip label="New blank file">
              <Button variant="ghost" size="icon-sm" aria-label="New blank file" onClick={newBlank}>
                <FilePenLine />
              </Button>
            </Tip>
            <Tip label="Quick open" keys={mod + "P"}>
              <Button variant="ghost" size="icon-sm" aria-label="Quick open" disabled={!dir} onClick={() => setDialog("quick-open")}>
                <Search />
              </Button>
            </Tip>
            <Tip label="Wrap long lines" keys={mac ? "⌥Z" : "Alt+Z"}>
              {/* The span keeps the tooltip's data-state off the toggle, which uses the same attribute for on and off. */}
              <span>
                <Toggle size="sm" aria-label="Wrap long lines" pressed={wrap} onPressedChange={toggleWrap}>
                  <WrapText />
                </Toggle>
              </span>
            </Tip>
            <DocumentMenu />
          </>
        )}
        <DropdownMenu>
          <Tip label="Theme">
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Theme">
                <Sun className="dark:hidden" />
                <Moon className="hidden dark:block" />
              </Button>
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent align="end">
            <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemeMode)}>
              <DropdownMenuRadioItem value="system"><Monitor /> System</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="light"><Sun /> Light</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark"><Moon /> Dark</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <DropdownMenu>
          <Tip label="Help and feedback">
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label="Help and feedback">
                <CircleHelp />
              </Button>
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent align="end">
            <DropdownMenuItem asChild>
              <a href={links["whats-new"]} target="_blank" rel="noopener"><Sparkles /> What's new</a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={links["report-bug"]} target="_blank" rel="noopener"><Bug /> Report a bug</a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={links["suggest-idea"]} target="_blank" rel="noopener"><Lightbulb /> Suggest an idea</a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">Version {appVersion}</DropdownMenuLabel>
          </DropdownMenuContent>
        </DropdownMenu>
        {!home && (
          <Button size="sm" disabled={!dirty} title={`Save (${mod}S)`} onClick={() => saveFile()}>
            Save
          </Button>
        )}
      </div>
    </header>
  )
}
