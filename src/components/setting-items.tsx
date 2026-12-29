import { Bug, Languages, Lightbulb, Monitor, Moon, Sparkles, Sun } from "lucide-react"
import { DropdownMenuItem, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu"
import { LANGUAGES, t, type LanguageMode } from "@/lib/i18n"
import { appVersion, links } from "@/lib/links"
import type { ThemeMode } from "@/mdDesk"
import { setLanguage, setTheme, useDesk } from "@/store"

// The entries of Settings and Help. They have buttons of their own in a wide window and are part of the ⋮ menu in a narrow one.

const Label = ({ children }: { children: React.ReactNode }) => (
  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">{children}</DropdownMenuLabel>
)

export function SettingItems() {
  const theme = useDesk((s) => s.theme)
  const language = useDesk((s) => s.language)
  return (
    <>
      <Label>{t("Theme")}</Label>
      <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setTheme(v as ThemeMode)}>
        <DropdownMenuRadioItem value="system"><Monitor /> {t("System")}</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="light"><Sun /> {t("Light")}</DropdownMenuRadioItem>
        <DropdownMenuRadioItem value="dark"><Moon /> {t("Dark")}</DropdownMenuRadioItem>
      </DropdownMenuRadioGroup>
      <DropdownMenuSeparator />
      <Label>{t("Language")}</Label>
      <DropdownMenuRadioGroup value={language} onValueChange={(v) => setLanguage(v as LanguageMode)}>
        <DropdownMenuRadioItem value="system"><Languages /> {t("System")}</DropdownMenuRadioItem>
        {Object.entries(LANGUAGES).map(([code, name]) => (
          <DropdownMenuRadioItem key={code} value={code} lang={code} className="pl-14">{name}</DropdownMenuRadioItem>
        ))}
      </DropdownMenuRadioGroup>
    </>
  )
}

export function HelpItems() {
  return (
    <>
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
      <Label>{t("Version {version}", { version: appVersion })}</Label>
    </>
  )
}
