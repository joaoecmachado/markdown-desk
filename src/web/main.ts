// Entry of the web version: checks the browser, installs the bridge, then starts the same app as the desktop.
import "../index.css"
import "./title-bar.css"

async function begin() {
  if (!("showDirectoryPicker" in window)) {
    const box = document.createElement("div")
    box.className = "flex h-full flex-col items-center justify-center gap-2 p-6 text-center"
    const h = Object.assign(document.createElement("h1"), { textContent: "Open this page in Edge or Chrome", className: "text-lg font-medium" })
    const p = Object.assign(document.createElement("p"), {
      textContent: "Markdown Desk edits the files on your computer, and this browser can't open folders for a web page. Use Microsoft Edge or Google Chrome on a computer.",
      className: "max-w-md text-muted-foreground",
    })
    box.append(h, p)
    document.getElementById("root")!.append(box)
    return
  }
  const { ready } = await import("./bridge")
  ready()
  await import("../main")
  if (import.meta.env.PROD) navigator.serviceWorker?.register("sw.js").catch((e) => console.warn("Offline use is off:", e.message))
}
begin()
