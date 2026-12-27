/** The mark from build/mark.svg, in the theme's text colour. Under 32 px wide it is one ink, without the yellow point. */
export function Logo({ oneInk, className }: { oneInk?: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 800 720" className={className} aria-hidden data-slot="logo">
      <path fill="currentColor" d="M220 0H580A220 220 0 0 1 800 220V680A40 40 0 0 1 760 720H620A40 40 0 0 1 580 680V255A35 35 0 0 0 510 255V580H290V255A35 35 0 0 0 220 255V680A40 40 0 0 1 180 720H40A40 40 0 0 1 0 680V220A220 220 0 0 1 220 0Z" />
      <path fill={oneInk ? "currentColor" : "#fdc700"} d="M510 580L411.01 705.99A14 14 0 0 1 388.99 705.99L290 580Z" />
    </svg>
  )
}
