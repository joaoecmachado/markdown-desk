import { useEffect, useRef, useState } from "react"
import { Menu } from "lucide-react"
import { Tip } from "@/components/tip"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator, DropdownMenuShortcut,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { t } from "@/lib/i18n"
import type { MenuEntry } from "@/mdDesk"
import { desk } from "@/store"

/**
 * File, Edit, View and Help. They have no bar of their own because the top bar is the window's title bar.
 * main.js has the only list of what is in them; here they are drawn like the app's other menus, so they follow the theme.
 */
export function AppMenu() {
  const [entries, setEntries] = useState<MenuEntry[] | null>(null)
  const before = useRef<HTMLElement | null>(null)
  const chosen = useRef<string | null>(null)

  const open = async () => {
    before.current = document.activeElement as HTMLElement | null
    chosen.current = null
    setEntries(await desk.getMenu!())
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key !== "F10" || e.ctrlKey || e.altKey || e.shiftKey || e.metaKey) return
      e.preventDefault()
      if (!document.querySelector('[role="menu"], [role="dialog"]')) open()
    }
    window.addEventListener("keydown", key)
    return () => window.removeEventListener("keydown", key)
  }, [])

  return (
    <DropdownMenu open={!!entries} onOpenChange={(now) => (now ? open() : setEntries(null))}>
      <Tip label={t("Menu")} keys="F10">
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={t("Menu")}><Menu /></Button>
        </DropdownMenuTrigger>
      </Tip>
      <DropdownMenuContent
        align="start"
        className="min-w-40"
        onCloseAutoFocus={(e) => {
          // Undo, Copy and Paste work on what has the focus, so it goes back to the text before the entry runs.
          const id = chosen.current
          if (!id) return
          e.preventDefault()
          before.current?.focus()
          desk.runMenu!(id)
        }}
      >
        <Entries entries={entries ?? []} choose={(id) => (chosen.current = id)} />
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function Entries({ entries, choose }: { entries: MenuEntry[]; choose: (id: string) => void }) {
  if (entries.some((e) => e.type === "radio")) return (
    <DropdownMenuRadioGroup value={entries.find((e) => e.checked)?.id}>
      {entries.map((e) => <DropdownMenuRadioItem key={e.id} value={e.id} onSelect={() => choose(e.id)}>{e.label}</DropdownMenuRadioItem>)}
    </DropdownMenuRadioGroup>
  )
  return entries.map((e) =>
    e.type === "separator" ? <DropdownMenuSeparator key={e.id} />
    : e.submenu ? (
      <DropdownMenuSub key={e.id}>
        <DropdownMenuSubTrigger>{e.label}</DropdownMenuSubTrigger>
        <DropdownMenuPortal>
          <DropdownMenuSubContent className="max-h-(--radix-dropdown-menu-content-available-height) min-w-56 overflow-y-auto">
            <Entries entries={e.submenu} choose={choose} />
          </DropdownMenuSubContent>
        </DropdownMenuPortal>
      </DropdownMenuSub>
    ) : (
      <DropdownMenuItem key={e.id} disabled={!e.enabled} onSelect={() => choose(e.id)}>
        {e.label}
        {e.keys && <DropdownMenuShortcut className="pl-6 tracking-normal">{e.keys}</DropdownMenuShortcut>}
      </DropdownMenuItem>
    )
  )
}
