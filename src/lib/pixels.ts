/**
 * Pure pixel maths for the paper-to-sticker pipeline.
 *
 * Kept free of canvas and DOM APIs so it can be tested directly in Node.
 */

export type Pixels = {
  data: Uint8ClampedArray
  width: number
  height: number
}

export type Bounds = {
  x: number
  y: number
  width: number
  height: number
}

const DEFAULT_THRESHOLD = 0.7

function luminanceAt(data: Uint8ClampedArray, index: number): number {
  // Already-transparent pixels count as paper, so cut-outs stay clean.
  if (data[index + 3] < 8) return 255
  return Math.round(0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2])
}

/** Measures the darkest 4% (ink) and lightest region (paper) of the drawing. */
export function inkToPaperRange({ data, width, height }: Pixels): {
  ink: number
  paper: number
  span: number
} {
  const total = width * height
  const histogram = new Uint32Array(256)
  for (let pixel = 0, index = 0; pixel < total; pixel += 1, index += 4) {
    histogram[luminanceAt(data, index)] += 1
  }

  const percentile = (fraction: number): number => {
    if (total === 0) return 255
    const target = total * fraction
    let seen = 0
    for (let value = 0; value < 256; value += 1) {
      seen += histogram[value]
      if (seen >= target) return value
    }
    return 255
  }

  let ink = percentile(0.04)
  const paper = percentile(0.96)
  if (paper - ink < 24) ink = Math.max(0, paper - 24)
  return { ink, paper, span: Math.max(24, paper - ink) }
}

/**
 * Makes paper transparent while keeping the drawing, in place.
 * Higher threshold keeps more of the drawing (and more paper noise).
 */
export function cutPaper(pixels: Pixels, threshold: number = DEFAULT_THRESHOLD): void {
  const { data, width, height } = pixels
  const value = Number.isFinite(threshold) ? Math.min(1, Math.max(0, threshold)) : DEFAULT_THRESHOLD
  const { ink, span } = inkToPaperRange(pixels)
  const cutoff = ink + span * value
  const feather = Math.max(10, span * 0.22)

  const total = width * height
  for (let pixel = 0, index = 0; pixel < total; pixel += 1, index += 4) {
    const light = luminanceAt(data, index)
    const opacity = Math.min(1, Math.max(0, (cutoff - light) / feather))
    data[index + 3] = Math.min(data[index + 3], Math.round(opacity * 255))
  }
}

/** Tight box around everything still visible, or null for a blank sticker. */
export function contentBounds(pixels: Pixels, minAlpha: number = 10): Bounds | null {
  const { data, width, height } = pixels
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > minAlpha) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }

  if (maxX < 0) return null
  return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
}
