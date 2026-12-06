import { describe, expect, it } from 'vitest'
import { fitText, wrapText } from '../src/lib/wrap'

/** Pretends every character is 10 px wide, which makes the maths easy to follow. */
const measure = (text: string) => text.length * 10

describe('wrapText', () => {
  it('keeps short text on one line', () => {
    expect(wrapText('Zara ran', measure, 100)).toEqual(['Zara ran'])
  })

  it('breaks at spaces before the limit', () => {
    // "Zara ran" is 8 chars = 80 px; adding " up" would be 110 px, past 100.
    expect(wrapText('Zara ran up', measure, 100)).toEqual(['Zara ran', 'up'])
  })

  it('keeps paragraphs as separate blocks', () => {
    expect(wrapText('One\nTwo', measure, 100)).toEqual(['One', 'Two'])
  })

  it('keeps a blank line for an empty paragraph', () => {
    expect(wrapText('One\n\nTwo', measure, 100)).toEqual(['One', '', 'Two'])
  })

  it('breaks a single word that is wider than the box instead of overflowing', () => {
    const lines = wrapText('Supercalifragilistic', measure, 100)
    expect(lines.length).toBeGreaterThan(1)
    for (const line of lines) expect(measure(line)).toBeLessThanOrEqual(100)
    expect(lines.join('')).toBe('Supercalifragilistic')
  })

  it('never drops words', () => {
    const text = 'Zara climbed the hill and froze the whole river with one wave'
    expect(wrapText(text, measure, 90).join(' ')).toBe(text)
  })

  it('returns a single empty line for empty text', () => {
    expect(wrapText('', measure, 100)).toEqual([''])
  })
})

describe('fitText', () => {
  const sizes = [40, 30, 24]

  it('picks the biggest size that fits', () => {
    const fitted = fitText('Zara', measure, 100, 200, sizes)
    expect(fitted.size).toBe(40)
    expect(fitted.clipped).toBe(false)
  })

  it('steps down a size when the big one is too tall', () => {
    // At 40 the line step is 56, so two lines need 112 > 100.
    const fitted = fitText('Zara ran up the hill', measure, 100, 100, sizes)
    expect(fitted.size).toBeLessThan(40)
    expect(fitted.lines.length * fitted.step).toBeLessThanOrEqual(100)
  })

  it('reports clipped text when even the smallest size overflows', () => {
    const fitted = fitText('a b c d e f g h i j k l m n o p q r s t', measure, 100, 20, sizes)
    expect(fitted.size).toBe(24)
    expect(fitted.clipped).toBe(true)
    expect(fitted.lines.at(-1)?.endsWith('…')).toBe(true)
  })

  it('keeps the line height in proportion to the size', () => {
    const fitted = fitText('Zara', measure, 500, 500, sizes, 1.5)
    expect(fitted.step).toBe(fitted.size * 1.5)
  })

  it('accepts sizes in any order', () => {
    expect(fitText('Zara', measure, 100, 200, [24, 40, 30]).size).toBe(40)
  })
})
