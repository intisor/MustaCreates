export type StripPanel = {
  x: number
  y: number
  size: number
}

export type StripLayout = {
  width: number
  height: number
  panelSize: number
  padding: number
  headerHeight: number
  footerHeight: number
  panels: StripPanel[]
}

export type StripOptions = {
  panelSize?: number
  padding?: number
  headerHeight?: number
  footerHeight?: number
  gap?: number
}

/**
 * Pure geometry for a vertical comic-strip PNG of a cartoon's shots.
 * Kept DOM-free so layout invariants stay unit tested in Node.
 */
export function layoutCartoonStrip(shotCount: number, options: StripOptions = {}): StripLayout {
  const count = Math.max(1, Math.floor(shotCount))
  const panelSize = options.panelSize ?? 720
  const padding = options.padding ?? 48
  const headerHeight = options.headerHeight ?? 96
  const footerHeight = options.footerHeight ?? 56
  const gap = options.gap ?? 32

  const width = panelSize + padding * 2
  const panelsHeight = count * panelSize + (count - 1) * gap
  const height = padding + headerHeight + panelsHeight + footerHeight + padding

  const panels: StripPanel[] = []
  let y = padding + headerHeight
  for (let i = 0; i < count; i += 1) {
    panels.push({ x: padding, y, size: panelSize })
    y += panelSize + gap
  }

  return {
    width,
    height,
    panelSize,
    padding,
    headerHeight,
    footerHeight,
    panels,
  }
}
