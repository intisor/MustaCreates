import { describe, expect, it } from 'vitest'
import {
  closeGaps,
  describePart,
  findParts,
  inkGrid,
  labelBlobs,
  nextKind,
  partLabel,
  splitAtWaist,
} from '../src/lib/whiteboard'
import type { Mask } from '../src/lib/rig'

/** A blank page with a helper to paint rectangles of "ink" on it. */
function page(width = 200, height = 140) {
  const data = new Uint8ClampedArray(width * height * 4)
  const paint = (left: number, top: number, w: number, h: number) => {
    for (let y = top; y < top + h; y += 1) {
      for (let x = left; x < left + w; x += 1) {
        if (x < 0 || y < 0 || x >= width || y >= height) continue
        data[(y * width + x) * 4 + 3] = 255
      }
    }
  }
  const mask: Mask = { data, width, height }
  return { mask, paint }
}

describe('finding what is on the page', () => {
  it('sees a separate drawing for each thing, far apart', () => {
    const { mask, paint } = page()
    paint(10, 20, 24, 90) // a tall person on the left
    paint(120, 100, 50, 26) // a wide animal on the right
    const parts = findParts(mask)
    expect(parts).toHaveLength(2)
  })

  it('joins a drawing whose pen skipped a pixel', () => {
    const { mask, paint } = page()
    paint(10, 20, 24, 40)
    // A one-pixel gap, exactly what a quick finger stroke leaves.
    paint(10, 61, 24, 40)
    expect(findParts(mask, { gap: 1 })).toHaveLength(1)
  })

  it('does not join two things drawn a clear distance apart', () => {
    const { mask, paint } = page()
    paint(10, 20, 24, 90)
    paint(50, 20, 24, 90) // 16px to the right, deliberately apart
    expect(findParts(mask)).toHaveLength(2)
  })

  it('throws away dust but keeps the speckles inside a drawing', () => {
    const { mask, paint } = page()
    paint(40, 20, 40, 90) // a body
    paint(80, 20, 1, 1) // one pixel of dust, outside
    paint(55, 30, 1, 1) // a dot inside the body, like an eye
    const parts = findParts(mask, { minPixels: 40 })
    expect(parts).toHaveLength(1)
    // The dot inside must not become its own card.
    expect(parts[0].pixels).toBe(40 * 90 + 1)
  })

  it('cuts two figures that only touch at the hands', () => {
    const { mask, paint } = page()
    paint(20, 20, 36, 90) // a person
    paint(76, 20, 36, 90) // a friend, standing apart
    paint(55, 60, 22, 7) // holding hands: one thin bridge, so one blob
    const parts = findParts(mask, { minPixels: 40 }).sort((a, b) => a.box.left - b.box.left)
    expect(parts).toHaveLength(2)
    expect(parts[0].box.right).toBeLessThan(parts[1].box.left)
    // Both halves still know they are a person, not a leftover sliver.
    expect(parts.map((part) => part.kind)).toEqual(['person', 'person'])
  })

  it('never cuts a single wide drawing that has no waist', () => {
    const { mask, paint } = page()
    paint(20, 60, 150, 30) // one solid band: a hill
    const ink = inkGrid(mask)
    const [box] = findParts(mask).map((part) => part.box)
    expect(box).toEqual({ left: 20, top: 60, right: 169, bottom: 89 })
    expect(splitAtWaist(box, ink, mask.width)).toHaveLength(1)
  })
})

describe('labelling blobs', () => {
  it('numbers blobs from one and counts them', () => {
    const { mask, paint } = page(40, 40)
    paint(2, 2, 5, 5)
    paint(20, 20, 5, 5)
    const ink = inkGrid(mask)
    const { count } = labelBlobs(ink, 40, 40)
    expect(count).toBe(2)
  })

  it('treats a diagonal touch as two marks, so a corner cannot glue things', () => {
    const { mask, paint } = page(40, 40)
    paint(2, 2, 5, 5)
    paint(7, 7, 5, 5) // shares only a corner with the first
    const ink = inkGrid(mask)
    expect(labelBlobs(ink, 40, 40).count).toBe(2)
  })

  it('grows ink only by the radius asked for', () => {
    const { mask, paint } = page(20, 20)
    paint(10, 10, 1, 1)
    const ink = inkGrid(mask)
    const grown = closeGaps(ink, 20, 20, 2)
    let count = 0
    for (let index = 0; index < grown.length; index += 1) count += grown[index]
    // Two passes of four-neighbour growth from one pixel: 1 + 4 + 8.
    expect(count).toBe(13)
  })
})

describe('guessing what a thing is', () => {
  const pageSize = { width: 400, height: 300 }
  const kindOf = (left: number, top: number, right: number, bottom: number) =>
    describePart({ left, top, right, bottom }, pageSize).kind

  it('reads a tall thin drawing as a person', () => {
    expect(kindOf(100, 40, 140, 260)).toBe('person')
  })

  it('reads a long low drawing as an animal', () => {
    expect(kindOf(60, 200, 200, 250)).toBe('animal')
  })

  it('reads a wide band at the bottom as the ground', () => {
    expect(kindOf(0, 276, 399, 299)).toBe('place')
  })

  it('reads a page-filling drawing as the place itself', () => {
    expect(kindOf(0, 0, 399, 299)).toBe('place')
  })

  it('calls anything else a thing rather than guessing harder', () => {
    expect(kindOf(150, 120, 210, 190)).toBe('thing')
  })

  it('gives a reason she could read', () => {
    const { reason } = describePart({ left: 100, top: 40, right: 140, bottom: 260 }, pageSize)
    expect(reason.length).toBeGreaterThan(10)
    expect(reason.endsWith('.')).toBe(true)
  })

  it('cycles kinds with one tap and labels them in words', () => {
    expect(nextKind('person')).toBe('animal')
    expect(nextKind('animal')).toBe('thing')
    expect(nextKind('thing')).toBe('place')
    expect(nextKind('place')).toBe('person')
    expect(partLabel('person', 0)).toBe('Person')
    expect(partLabel('animal', 1)).toBe('Animal 2')
  })
})
