const REPO = "https://github.com/joaoecmachado/markdown-desk"

type Brands = { platform: string; brands: { brand: string; version: string }[] }

/** "Windows, Microsoft Edge 143", from what the browser says about itself. */
export function describeSystem(data?: Brands): string {
  if (!data) return ""
  const known = data.brands.filter((b) => !/not.?a.?brand/i.test(b.brand.replace(/[^a-z]+/gi, " ")))
  const b = known.find((b) => b.brand !== "Chromium") ?? known[0]
  return [data.platform, b && `${b.brand} ${b.version}`].filter(Boolean).join(", ")
}

/** The person sees and can change what is filled in before sending. Never put file names or text here. */
export const makeLinks = (version: string, system: string) => ({
  "whats-new": `${REPO}/releases`,
  "report-bug": `${REPO}/issues/new?${new URLSearchParams({ template: "bug.yml", version, system })}`,
  "suggest-idea": `${REPO}/issues/new?template=idea.yml`,
})

export const appVersion = __APP_VERSION__
export const links = makeLinks(appVersion, describeSystem((navigator as { userAgentData?: Brands }).userAgentData))
