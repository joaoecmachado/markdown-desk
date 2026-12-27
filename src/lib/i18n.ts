// The interface in several languages. The English text is the key; src/locales has the others.
// main.js has its own texts for the native menus, in main-text.js.
import { es } from "@/locales/es"
import { fr } from "@/locales/fr"
import { pt } from "@/locales/pt"

export type Text = keyof typeof es
export type Language = "en" | "es" | "fr" | "pt"
export type LanguageMode = "system" | Language
/** Each in its own language, so that anyone can find theirs. */
export const LANGUAGES: Record<Language, string> = { en: "English", es: "Español", fr: "Français", pt: "Português (Portugal)" }
const TAG: Record<Language, string> = { en: "en", es: "es", fr: "fr", pt: "pt-PT" }
const words: Partial<Record<Language, Record<Text, string>>> = { es, fr, pt }

let now: Language = "en"
export const language = () => now
export const languageTag = () => TAG[now]

/** The first of the system's languages that the app has. */
export function pickLanguage(mode: LanguageMode, system: readonly string[]): Language {
  if (mode !== "system") return mode
  for (const l of system) {
    const base = l.toLowerCase().split("-")[0]
    if (base in LANGUAGES) return base as Language
  }
  return "en"
}
export function setWords(language: Language) {
  now = language
  document.documentElement.lang = TAG[language]
}

type Values = Record<string, string | number>
export function t(text: Text, values: Values = {}): string {
  return (words[now]?.[text] ?? text).replace(/\{(\w+)\}/g, (all, k) => String(values[k] ?? all))
}
/** Picks the text for one or for several, by the rules of the language. {n} is the number. */
export function plural(n: number, one: Text, many: Text): string {
  return t(new Intl.PluralRules(TAG[now]).select(n) === "one" ? one : many, { n })
}
