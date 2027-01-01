// The bridge from preload.js. Rejections carry messages such as "ENOENT: ...".
import type { LanguageMode } from "@/lib/i18n"

export type ThemeMode = "system" | "light" | "dark"

export interface MenuEntry {
  id: string
  type: string
  label: string
  enabled: boolean
  checked: boolean
  /** The shortcut as shown, or empty. */
  keys: string
  submenu?: MenuEntry[]
}

export interface WindowControls {
  /** Whether the window fills the screen, maximised or in full screen. */
  isMaximized(): Promise<boolean>
  onMaximized(fn: (maximized: boolean) => void): () => void
  minimize(): Promise<void>
  toggleMaximize(): Promise<void>
  /** Asks about unsaved files first. */
  close(): Promise<void>
}

/** file: whether the installer for this copy of the app is there yet. */
export type Update = { version: string; file: boolean }
/** Whether the app looks for updates on its own. The Store version leaves that to Windows. */
export type UpdateMode = "on" | "off" | "store"

export interface MdDesk {
  platform: string
  fs: {
    readdir(path: string): Promise<{ name: string; isDirectory: boolean; isFile: boolean; isSymbolicLink: boolean }[]>
    stat(path: string): Promise<{ isDirectory: boolean; isFile: boolean; size: number; mtimeMs: number }>
    readFile(path: string, encoding: "utf8" | "base64"): Promise<string>
    writeFile(path: string, data: string): Promise<void>
    /** Fails with EEXIST instead of overwriting. */
    createFile(path: string, data: string): Promise<void>
    /** A new picture, as base64. Fails with EEXIST instead of overwriting. */
    createImage(path: string, base64: string): Promise<void>
    exists(path: string): Promise<boolean>
    realpath(path: string): Promise<string>
  }
  homedir(): Promise<string>
  pickFolder(from?: string): Promise<string | null>
  pickFile(from?: string): Promise<string | null>
  /** Asks where to save a new file and returns the path. The system asks before an existing file is replaced. */
  pickNewFile(name: string, from?: string): Promise<string | null>
  /** Desktop only: asks for a place and prints the page there. Browsers do this in their print window. */
  savePdf?(name: string, from?: string): Promise<string | null>
  reveal(path: string): Promise<void>
  initialPath(): Promise<string | null>
  /** Windows and Linux desktop only, where the top bar is also the window's title bar and the page draws the menus. */
  getMenu?(): Promise<MenuEntry[]>
  runMenu?(id: string): Promise<void>
  window?: WindowControls
  getTheme(): Promise<ThemeMode>
  /** mode is what the person chose; system lists the computer's languages, best first. */
  getLanguage(): Promise<{ mode: LanguageMode; system: string[] }>
  setLanguage(mode: LanguageMode): Promise<void>
  setTheme(mode: ThemeMode): Promise<void>
  /** Desktop only. */
  updates?: {
    mode(): Promise<UpdateMode>
    setAutomatic(on: boolean): Promise<void>
    /** Null when this is the newest version. Fails with EOFFLINE or EREFUSED. */
    check(): Promise<Update | null>
    /** The same, but at most once a day, and only if it is allowed and not about a skipped version. */
    checkIfDue(): Promise<Update | null>
    /** Don't bring up the version just found again. */
    skip(): Promise<void>
    /** Opens the download of the version just found in the browser, or the Microsoft Store's updates page. */
    open(): Promise<void>
  }
  setDirty(count: number): Promise<void>
  closeNow(): Promise<void>
  onMenu(fn: (action: string) => void): () => void
  onOpenPath(fn: (path: string) => void): () => void
  pathForFile(file: File): string
  /** Only in the web version, where the browser hands out folders one by one and may ask again after a restart. */
  web?: {
    pathForDrop(item: DataTransferItem): Promise<string | null>
    /** Files opened without their folder are listed under this made-up path. */
    loose: string
    /** Finds the folder of such a file, asking the person if needed, and returns the file's path in it. Must run from a click. */
    folderOf(path: string): Promise<string | null>
    /** The file's path in an open folder, once there is one. The old path stops working. */
    settle(path: string): Promise<string | null>
    /** Asks the browser for the folder or file of a path from an earlier visit, and returns its path now; null when refused. Must run from a click. */
    allow(path: string): Promise<string | null>
    lastFolder(): Promise<{ path: string; name: string; granted: boolean } | null>
    /** Must run from a click: the browser asks the person. */
    allowLastFolder(): Promise<boolean>
    forgetLastFolder(): Promise<void>
    /** Called when a new version is stored and waiting. */
    onUpdate(fn: () => void): () => void
    /** Looks for a new version now; true once one is stored and waiting. */
    checkUpdate(): Promise<boolean>
    /** Reloads into the new version. */
    update(): void
  }
}

declare global {
  interface Window {
    mdDesk: MdDesk
  }
}
