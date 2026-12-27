import { StrictMode } from "react"
import { createRoot } from "react-dom/client"
import { App } from "@/app"
import { startLanguage } from "@/store"
import "./index.css"

await startLanguage()

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
)
