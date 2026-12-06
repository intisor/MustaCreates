/**
 * Fitting words into a box.
 *
 * Pure maths, no canvas: callers pass a `measure` function (on a canvas it is
 * `context.measureText`), which keeps the wrapping rules unit testable in Node.
 */

/** One measuring function at a fixed font size. */
export type Measure = (text: string) => number

/** Splits text into lines no wider than `maxWidth`, keeping paragraphs. */
export function wrapText(text: string, measure: Measure, maxWidth: number): string[] {
  const lines: string[] = []
  for (const paragraph of text.split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      lines.push('')
      continue
    }
    let line = ''
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (measure(candidate) <= maxWidth) {
        line = candidate
        continue
      }
      if (line) lines.push(line)
      line = word
      // A single word longer than the box has to be broken, or it runs off the page.
      while (measure(line) > maxWidth && line.length > 1) {
        let cut = line.length - 1
        while (cut > 1 && measure(line.slice(0, cut)) > maxWidth) cut -= 1
        lines.push(line.slice(0, cut))
        line = line.slice(cut)
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

export type Fitted = {
  /** The size that was actually used. */
  size: number
  lines: string[]
  /** Distance between baselines. */
  step: number
  /** True when even the smallest size could not hold all the words. */
  clipped: boolean
}

/**
 * Picks the biggest font size whose wrapped text still fits the height budget.
 *
 * Long stories shrink instead of spilling off the bottom of the picture; if even
 * the smallest size overflows, the last line is shortened with an ellipsis.
 */
export function fitText(
  text: string,
  measureAt: (text: string, size: number) => number,
  maxWidth: number,
  maxHeight: number,
  sizes: number[],
  lineRatio = 1.4,
): Fitted {
  const ordered = [...sizes].sort((a, b) => b - a)
  const smallest = ordered[ordered.length - 1] ?? 12

  for (const size of ordered) {
    const lines = wrapText(text, (line) => measureAt(line, size), maxWidth)
    const step = size * lineRatio
    if (lines.length * step <= maxHeight) {
      return { size, lines, step, clipped: false }
    }
  }

  const step = smallest * lineRatio
  const room = Math.max(1, Math.floor(maxHeight / step))
  const lines = wrapText(text, (line) => measureAt(line, smallest), maxWidth)
  const kept = lines.slice(0, room)
  if (lines.length > room && kept.length > 0) {
    const last = kept.length - 1
    kept[last] = `${kept[last].replace(/\s+$/, '')}…`
  }
  return { size: smallest, lines: kept, step, clipped: true }
}
