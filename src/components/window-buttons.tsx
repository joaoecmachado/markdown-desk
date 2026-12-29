import { useEffect, useState } from "react"
import { Copy, Minus, Square, X } from "lucide-react"
import { Tip } from "@/components/tip"
import { Button } from "@/components/ui/button"
import { t } from "@/lib/i18n"
import type { WindowControls } from "@/mdDesk"

/** Minimise, maximise and close, drawn like the other buttons of the top bar. */
export function WindowButtons({ win }: { win: WindowControls }) {
  const [maximized, setMaximized] = useState(false)
  useEffect(() => {
    win.isMaximized().then(setMaximized)
    return win.onMaximized(setMaximized)
  }, [win])
  const size = maximized ? t("Restore") : t("Maximise")
  return (
    <div data-slot="window-buttons" className="absolute top-0 right-3 flex h-12 items-center gap-1">
      <Tip label={t("Minimise")}>
        <Button variant="ghost" size="icon-sm" aria-label={t("Minimise")} onClick={win.minimize}><Minus /></Button>
      </Tip>
      <Tip label={size}>
        {/* Two windows, one behind the other, as Windows shows it. */}
        <Button variant="ghost" size="icon-sm" aria-label={size} onClick={win.toggleMaximize}>
          {maximized ? <Copy className="size-3.5 -scale-x-100" /> : <Square className="size-3.5" />}
        </Button>
      </Tip>
      <Tip label={t("Close")}>
        <Button variant="ghost" size="icon-sm" aria-label={t("Close")} onClick={win.close}><X /></Button>
      </Tip>
    </div>
  )
}
