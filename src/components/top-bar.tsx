import { useEffect, useRef } from "react"
import { Bug, CircleHelp, FilePenLine, House, Languages, Lightbulb, Menu, Monitor, Moon, Search, Settings, Sparkles, Sun, WrapText } from "lucide-react"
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
import { LANGUAGES, t, type LanguageMode } from "@/lib/i18n"
import { appVersion, links } from "@/lib/links"
import type { ThemeMode } from "@/mdDesk"
import {
  closeFolder, COLUMNS, desk, docOf, isDirty, mac, mod, newBlank, paths, saveFile, setDialog, setLanguage, setTheme, toggleColumn, toggleWrap, useDesk, type Column,
} from "@/store"

const NAMES = { files: "Files", source: "Source", preview: "Preview" } as const satisfies Record<Column, string>
const COLUMN = { files: "Files column", source: "Source column", preview: "Preview column" } as const satisfies Record<Column, string>

/** Opens File, Edit, View and the other menus, which have no bar of their own because the top bar is the title bar. */
function MenuButton() {
  const button = useRef<HTMLButtonElement>(null)
  const open = () => {
    const at = button.current!.getBoundingClientRect()
    desk.showMenu?.(at.left, at.bottom + 4)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "F10" || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return
      e.preventDefault()
      open()
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [])
  return (
    <Tip label={t("Menu")} keys="F10">
      <Button ref={button} variant="ghost" size="icon-sm" aria-label={t("Menu")} aria-haspopup="menu" onClick={open}>
        <Menu />
      </Button>
    </Tip>
  )
}

export function TopBar() {
  const cur = useDesk((s) => s.cur)
  const dir = useDesk((s) => s.dir)
  const dirty = useDesk((s) => isDirty(docOf(s)))
  const hidden = useDesk((s) => s.layout.hidden)
  const wrap = useDesk((s) => s.wrap)
  const theme = useDesk((s) => s.theme)
  const language = useDesk((s) => s.language)
  const home = !dir && !cur // nothing is open, so only what works without a file is shown
  const shown = COLUMNS.filter((c) => !hidden.includes(c))

  // The column switch is in the middle of the window, and moves left only when the buttons need the room.
  return (
    <header data-title-bar={desk.showMenu ? "" : undefined} className="grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(max-content,1fr)] items-center gap-3 border-b px-3">
      <div className="flex min-w-0 items-center gap-2">
        {desk.showMenu && <MenuButton />}
        <Logo line={2} className="ml-1 w-5 shrink-0 max-[720px]:hidden" />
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
        {!home && (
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
              <span className="max-[720px]:hidden">
                <Toggle size="sm" aria-label={t("Wrap long lines")} pressed={wrap} onPressedChange={toggleWrap}>
                  <WrapText />
                </Toggle>
              </span>
            </Tip>
            <DocumentMenu />
          </>
        )}
        <DropdownMenu>
          <Tip label={t("Settings")}>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon-sm" aria-label={t("Settings")}>
                <Settings />
              </Button>
            </DropdownMenuTrigger>
          </Tip>
          <DropdownMenuContent align="end">
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("Theme")}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemeMode)}>
              <DropdownMenuRadioItem value="system"><Monitor /> {t("System")}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="light"><Sun /> {t("Light")}</DropdownMenuRadioItem>
              <DropdownMenuRadioItem value="dark"><Moon /> {t("Dark")}</DropdownMenuRadioItem>
            </DropdownMenuRadioGroup>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("Language")}</DropdownMenuLabel>
            <DropdownMenuRadioGroup value={language} onValueChange={(v) => setLanguage(v as LanguageMode)}>
              <DropdownMenuRadioItem value="system"><Languages /> {t("System")}</DropdownMenuRadioItem>
              {Object.entries(LANGUAGES).map(([code, name]) => (
                <DropdownMenuRadioItem key={code} value={code} lang={code} className="pl-14">{name}</DropdownMenuRadioItem>
              ))}
            </DropdownMenuRadioGroup>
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
            <DropdownMenuItem asChild>
              <a href={links["whats-new"]} target="_blank" rel="noopener"><Sparkles /> {t("What's new")}</a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={links["report-bug"]} target="_blank" rel="noopener"><Bug /> {t("Report a bug")}</a>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <a href={links["suggest-idea"]} target="_blank" rel="noopener"><Lightbulb /> {t("Suggest an idea")}</a>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{t("Version {version}", { version: appVersion })}</DropdownMenuLabel>
          </DropdownMenuContent>
        </DropdownMenu>
        {!home && (
          <Button size="sm" className="disabled:bg-muted disabled:text-muted-foreground disabled:opacity-100" disabled={!dirty} title={`${t("Save")} (${mod}S)`} onClick={() => saveFile()}>
            {t("Save")}
          </Button>
        )}
      </div>
    </header>
  )
}
