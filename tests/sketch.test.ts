import { describe, expect, it } from 'vitest'
import { SKETCH_COLORS, SKETCH_SIZES, penWidth, pressureOf, strokeDots } from '../src/lib/sketch'

describe('strokeDots', () => {
  it('starts after the first sample and finishes exactly on the second', () => {
    const dots = strokeDots({ x: 0, y: 0 }, { x: 10, y: 0 })
    expect(dots.at(-1)).toEqual({ x: 10, y: 0 })
    expect(dots[0].x).toBeGreaterThan(0)
  })

  it('leaves no gap when the finger jumps a long way', () => {
    const dots = strokeDots({ x: 12, y: 40 }, { x: 512, y: 40 })
    expect(dots).toHaveLength(250)
    for (let index = 1; index < dots.length; index += 1) {
      const gap = Math.hypot(dots[index].x - dots[index - 1].x, dots[index].y - dots[index - 1].y)
      expect(gap).toBeLessThanOrEqual(2)
    }
  })

  it('keeps a diagonal line even in both directions', () => {
    const dots = strokeDots({ x: 0, y: 0 }, { x: 60, y: 80 }, 4)
    expect(dots).toHaveLength(25)
    const last = dots.at(-1)!
    expect(last.x).toBeCloseTo(60)
    expect(last.y).toBeCloseTo(80)
  })

  it('returns one dot for a tap that does not move', () => {
    expect(strokeDots({ x: 7, y: 9 }, { x: 7, y: 9 })).toEqual([{ x: 7, y: 9 }])
  })

  it('survives a zero or negative spacing', () => {
    expect(strokeDots({ x: 0, y: 0 }, { x: 5, y: 0 }, 0)).toHaveLength(5)
    expect(strokeDots({ x: 0, y: 0 }, { x: 5, y: 0 }, -3)).toHaveLength(5)
  })
})

describe('sketch palette', () => {
  it('starts with dark ink so a drawing is visible on white paper', () => {
    expect(SKETCH_COLORS[0].value).toBe('#1b1726')
  })

  it('offers a colour name for every swatch, for screen readers', () => {
    for (const option of SKETCH_COLORS) {
      expect(option.name).toMatch(/^[a-z]+$/)
      expect(option.value).toMatch(/^#[0-9a-f]{6}$/)
    }
  })

  it('has three pen sizes, thin to thick', () => {
    const sizes = SKETCH_SIZES.map((option) => option.value)
    expect(sizes).toHaveLength(3)
    expect(sizes[0]).toBeLessThan(sizes[1])
    expect(sizes[1]).toBeLessThan(sizes[2])
  })

  it('offers enough colours to colour a drawing in, each one different', () => {
    expect(SKETCH_COLORS.length).toBeGreaterThanOrEqual(12)
    expect(new Set(SKETCH_COLORS.map((option) => option.value)).size).toBe(SKETCH_COLORS.length)
  })
})

describe('pen pressure', () => {
  it('draws a finger and a mouse at exactly the chosen size', () => {
    expect(penWidth(16, pressureOf('touch', 0.3))).toBeCloseTo(16)
    expect(penWidth(16, pressureOf('mouse', 1))).toBeCloseTo(16)
  })

  it('gives a stylus a fine line when light and a bold one when pressed', () => {
    expect(penWidth(20, 0.15)).toBeLessThan(penWidth(20, 0.5))
    expect(penWidth(20, 0.9)).toBeGreaterThan(penWidth(20, 0.5))
    expect(penWidth(20, 1)).toBeCloseTo(29, 9)
  })

  it('treats a pen that reports no pressure as a normal press', () => {
    expect(pressureOf('pen', 0)).toBe(0.5)
    expect(pressureOf('pen', 1.4)).toBe(1)
    expect(pressureOf('pen', Number.NaN)).toBe(0.5)
  })

  it('never gives a negative or infinite width', () => {
    expect(penWidth(10, -2)).toBeGreaterThan(0)
    expect(penWidth(10, 2)).toBeCloseTo(14.5, 9)
    expect(Number.isFinite(penWidth(10, Number.NaN))).toBe(true)
  })
})
