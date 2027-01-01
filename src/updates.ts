// Asks the person about a new version. main.js (desktop) and web/update.ts (browser) do the looking.
import { toast } from "sonner"
import { t } from "@/lib/i18n"
import { appVersion } from "@/lib/links"
import type { Update } from "@/mdDesk"
import { desk, useDesk } from "@/store"

const HOUR = 3_600_000
const id = "update" // one message at a time
const plain = { id, description: undefined, action: undefined, cancel: undefined, duration: undefined }

function ask({ version, file }: Update) {
  toast.info(t("Version {version} is available", { version }), {
    ...plain,
    description: t("Do you want to update?"),
    duration: Infinity,
    action: {
      label: file ? t("Download") : t("Show"),
      onClick: async () => {
        await desk.updates!.open()
        if (file) toast.info(t("Downloading in your browser"), { ...plain, id: "update-next", description: t("When it is done, close Markdown Desk and open the downloaded file.") })
      },
    },
    cancel: { label: t("Not now"), onClick: () => void desk.updates!.skip() },
  })
}
function failed(e: unknown) {
  const refused = String((e as Error)?.message).startsWith("EREFUSED")
  toast.error(t("Couldn't check for updates"), { ...plain, description: refused ? t("GitHub refused the request. Try again later.") : t("There was no answer. Check your internet connection.") })
}
const latest = () => toast.success(t("You have the latest version"), { ...plain, description: t("Version {version}", { version: appVersion }) })

/** From the menu: always answers. */
export async function checkForUpdates() {
  if (useDesk.getState().updates === "store") return desk.updates!.open() // Windows updates the Store version, so its own page is the place to look
  toast.loading(t("Checking for updates…"), plain)
  try {
    if (desk.web) {
      if (!(await desk.web.checkUpdate())) return latest()
      toast.info(t("A new version is ready"), { ...plain, duration: Infinity, action: { label: t("Update"), onClick: () => desk.web!.update() }, cancel: { label: t("Not now"), onClick: () => {} } })
      return
    }
    const found = await desk.updates!.check()
    if (found) ask(found)
    else latest()
  } catch (e) {
    failed(e)
  }
}

export async function setAutomaticUpdates(on: boolean) {
  useDesk.setState({ updates: on ? "on" : "off" })
  await desk.updates!.setAutomatic(on)
}

/** On the desktop, looks on its own shortly after the start and while the app stays open. Says nothing unless there is news. */
export function keepLooking() {
  const updates = desk.updates
  if (!updates) return () => {}
  updates.mode().then((mode) => useDesk.setState({ updates: mode }))
  let last = 0
  const look = () => {
    if (Date.now() - last < HOUR) return
    last = Date.now()
    updates.checkIfDue().then((found) => found && ask(found), () => {}) // offline: the next time
  }
  const timer = setTimeout(look, 3000)
  const focus = () => last && look()
  addEventListener("focus", focus)
  return () => {
    clearTimeout(timer)
    removeEventListener("focus", focus)
  }
}
