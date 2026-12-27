/** The mark from build/mark.svg: the M in the theme's text colour, the arrow in the highlight. `line` is its thickness on a 24 grid. */
export function Logo({ line = 1.5, className }: { line?: number; className?: string }) {
  const edge = 4 - line / 2
  const size = 16 + line
  return (
    <svg viewBox={`${edge} ${edge} ${size} ${size}`} className={className} fill="none" strokeWidth={line} strokeLinecap="round" strokeLinejoin="round" aria-hidden data-slot="logo">
      <path className="stroke-highlight" d="M12 12v8m-4-4 4 4 4-4" />
      <path stroke="currentColor" d="M4 20V4l8 8 8-8v16" />
    </svg>
  )
}
