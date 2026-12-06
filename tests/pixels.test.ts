import { describe, expect, it } from 'vitest'
import { contentBounds, cutPaper, inkToPaperRange, type Pixels } from '../src/lib/pixels'

type Pixel = [number, number, number, number]

function makePixels(
  width: number,
  height: number,
  pixel: Pixel | ((x: number, y: number) => Pixel),
): Pixels {
  const data = new Uint8ClampedArray(width * height * 4)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const [r, g, b, a] = typeof pixel === 'function' ? pixel(x, y) : pixel
      const index = (y * width + x) * 4
      data[index] = r
      data[index + 1] = g
      data[index + 2] = b
      data[index + 3] = a
    }
  }
  return { data, width, height }
}

function alphaAt(pixels: Pixels, x: number, y: number): number {
  return pixels.data[(y * pixels.width + x) * 4 + 3]
}

function alphas(pixels: Pixels): number[] {
  const list: number[] = []
  for (let index = 3; index < pixels.data.length; index += 4) list.push(pixels.data[index])
  return list
}

function transparentCount(pixels: Pixels): number {
  return alphas(pixels).filter((alpha) => alpha === 0).length
}

/** White page with a black square from (40,40) to (60,60) and a soft pencil square. */
function sketch(): Pixels {
  return makePixels(100, 100, (x, y) => {
    if (x >= 40 && x < 60 && y >= 40 && y < 60) return [0, 0, 0, 255]
    if (x >= 10 && x < 30 && y >= 10 && y < 30) return [200, 200, 200, 255]
    return [250, 250, 250, 255]
  })
}

describe('inkToPaperRange', () => {
  it('finds darker ink below lighter paper', () => {
    const range = inkToPaperRange(sketch())
    expect(range.ink).toBeLessThan(range.paper)
    expect(range.span).toBeGreaterThanOrEqual(24)
  })

  it('keeps a usable span for a flat single-tone image', () => {
    const range = inkToPaperRange(makePixels(10, 10, [255, 255, 255, 255]))
    expect(range.span).toBeGreaterThanOrEqual(24)
    expect(Number.isFinite(range.ink)).toBe(true)
    expect(Number.isFinite(range.paper)).toBe(true)
  })

  it('does not divide by zero on an empty bitmap', () => {
    const range = inkToPaperRange({ data: new Uint8ClampedArray(0), width: 0, height: 0 })
    expect(range.paper).toBe(255)
    expect(range.span).toBeGreaterThan(0)
  })
})

describe('cutPaper', () => {
  it('makes paper transparent and keeps dark ink', () => {
    const pixels = sketch()
    cutPaper(pixels, 0.7)
    expect(alphaAt(pixels, 50, 50)).toBe(255)
    expect(alphaAt(pixels, 0, 0)).toBe(0)
    expect(alphaAt(pixels, 99, 99)).toBe(0)
  })

  it('keeps the darkest ink opaque at any usable threshold', () => {
    for (const threshold of [0.25, 0.5, 0.7, 1]) {
      const pixels = sketch()
      cutPaper(pixels, threshold)
      expect(alphaAt(pixels, 50, 50), `threshold ${threshold}`).toBe(255)
    }
  })

  it('keeps more of a faint pencil line as the threshold rises', () => {
    const low = sketch()
    cutPaper(low, 0.5)
    const high = sketch()
    cutPaper(high, 0.9)
    expect(alphaAt(high, 20, 20)).toBeGreaterThan(alphaAt(low, 20, 20))
  })

  it('clears everything on a blank white page', () => {
    const pixels = makePixels(40, 40, [255, 255, 255, 255])
    cutPaper(pixels, 0.7)
    expect(alphas(pixels).every((alpha) => alpha === 0)).toBe(true)
  })

  it('keeps a solid black drawing fully opaque', () => {
    const pixels = makePixels(20, 20, [0, 0, 0, 255])
    cutPaper(pixels, 0.7)
    expect(alphas(pixels).every((alpha) => alpha === 255)).toBe(true)
  })

  it('never makes a pixel more opaque than it started', () => {
    const pixels = makePixels(64, 64, (x, y) => {
      const shade = (x * 4 + y * 3) % 256
      return [shade, shade, shade, (x + y) % 256]
    })
    const before = alphas(pixels)
    cutPaper(pixels, 0.6)
    const after = alphas(pixels)
    for (let index = 0; index < before.length; index++) {
      expect(after[index]).toBeLessThanOrEqual(before[index])
    }
  })

  it('leaves already-transparent pixels transparent', () => {
    const pixels = makePixels(30, 30, (x) => (x < 15 ? [0, 0, 0, 0] : [0, 0, 0, 255]))
    cutPaper(pixels, 0.7)
    expect(alphaAt(pixels, 5, 5)).toBe(0)
  })

  it('treats transparent areas as paper when measuring the range', () => {
    const withHoles = makePixels(50, 50, (x) => (x < 25 ? [0, 0, 0, 0] : [245, 245, 245, 255]))
    const range = inkToPaperRange(withHoles)
    expect(range.ink).toBeGreaterThan(200)
  })

  it('clamps out-of-range thresholds instead of producing junk', () => {
    const tooLow = makePixels(20, 20, (x) => (x < 10 ? [30, 30, 30, 255] : [250, 250, 250, 255]))
    cutPaper(tooLow, -100)
    expect(alphas(tooLow).every((alpha) => alpha === 0)).toBe(true)

    const tooHigh = makePixels(20, 20, (x) => (x < 10 ? [30, 30, 30, 255] : [250, 250, 250, 255]))
    cutPaper(tooHigh, 42)
    expect(alphaAt(tooHigh, 2, 2)).toBe(255)
  })

  it('falls back to the default threshold for NaN', () => {
    const pixels = sketch()
    cutPaper(pixels, Number.NaN)
    expect(alphaAt(pixels, 50, 50)).toBe(255)
    expect(alphaAt(pixels, 0, 0)).toBe(0)
  })

  it('only ever writes whole-byte alphas', () => {
    const pixels = sketch()
    cutPaper(pixels, 0.63)
    for (const alpha of alphas(pixels)) {
      expect(Number.isInteger(alpha)).toBe(true)
      expect(alpha).toBeGreaterThanOrEqual(0)
      expect(alpha).toBeLessThanOrEqual(255)
    }
  })

  it('works on a single-pixel image', () => {
    const black = makePixels(1, 1, [0, 0, 0, 255])
    cutPaper(black, 0.7)
    expect(black.data[3]).toBe(255)

    const white = makePixels(1, 1, [255, 255, 255, 255])
    cutPaper(white, 0.7)
    expect(white.data[3]).toBe(0)
  })

  it('clears more of a blank page as the threshold drops', () => {
    const low = sketch()
    cutPaper(low, 0.2)
    const high = sketch()
    cutPaper(high, 0.95)
    expect(transparentCount(low)).toBeGreaterThanOrEqual(transparentCount(high))
  })
})

describe('contentBounds', () => {
  it('finds the tight box around the ink', () => {
    const pixels = sketch()
    cutPaper(pixels, 0.7)
    expect(contentBounds(pixels)).toEqual({ x: 40, y: 40, width: 20, height: 20 })
  })

  it('widens the box when a high threshold keeps faint pencil', () => {
    const pixels = sketch()
    cutPaper(pixels, 0.9)
    expect(contentBounds(pixels)).toEqual({ x: 10, y: 10, width: 50, height: 50 })
  })

  it('returns null for a fully transparent sticker', () => {
    const pixels = makePixels(20, 20, [255, 255, 255, 255])
    cutPaper(pixels, 0.7)
    expect(contentBounds(pixels)).toBeNull()
  })

  it('ignores near-transparent noise', () => {
    const pixels = makePixels(10, 10, (x, y) => {
      if (x === 0 && y === 0) return [0, 0, 0, 5]
      if (x === 9 && y === 9) return [0, 0, 0, 255]
      return [0, 0, 0, 0]
    })
    expect(contentBounds(pixels)).toEqual({ x: 9, y: 9, width: 1, height: 1 })
  })
})
