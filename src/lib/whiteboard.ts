/**
 * Cutting a messy page into separate drawings.
 *
 * She draws the way she draws on paper: a person here, a dog there, a hill under
 * both, a few loose scribbles. This file works out which marks belong together, so
 * the app can hand back "a person", "a dog", "a hill" as separate things instead of
 * one picture.
 *
 * This is the same job OpenCV's connected-components and contour finding do, written
 * in plain TypeScript so it runs offline on a phone in a few milliseconds. What it
 * cannot do is *know* what a dog is: telling a dog from a cat needs a trained model.
 * So it guesses the kind from simple shape facts — tall and thin looks like a person,
 * wide and low looks like an animal, wide and at the bottom looks like ground — and
 * she corrects the guess with one tap. Nothing is lost by a wrong guess.
 *
 * Pure maths and pixel reading: no canvas, no DOM, so every rule here is testable.
 */

import type { Mask } from './rig'

export type Box = { left: number; top: number; right: number; bottom: number }

export type PartKind = 'person' | 'animal' | 'thing' | 'place'

export type Part = {
  /** The tight box around this drawing's ink, in mask pixels. */
  box: Box
  /** Inked pixels, used to throw away dust. */
  pixels: number
  /** The guess, and how strongly the shape supports it. */
  kind: PartKind
  confidence: 'good' | 'maybe'
  /** Plain words for why it guessed that, shown to her with the result. */
  reason: string
}

export type FindOptions = {
  /**
   * How far apart two marks may be and still count as one drawing.
   *
   * A pen line drawn quickly has gaps of a pixel or two, and the dot on an "i" is
   * separate ink. Bridging small gaps keeps a figure whole. Anything much larger
   * would glue her person to the dog beside it.
   */
  gap?: number
  /** Marks smaller than this are dust: an accidental tap, a speck of the pen. */
  minPixels?: number
}

/** Which pixels are ink, as a flat 0/1 grid. */
export function inkGrid(mask: Mask, minAlpha = 24): Uint8Array {
  const grid = new Uint8Array(mask.width * mask.height)
  for (let index = 0; index < grid.length; index += 1) {
    grid[index] = mask.data[index * 4 + 3] > minAlpha ? 1 : 0
  }
  return grid
}

/** Grows the ink by `radius` pixels in four directions, bridging small pen gaps. */
export function closeGaps(grid: Uint8Array, width: number, height: number, radius: number): Uint8Array {
  let grown = grid
  for (let pass = 0; pass < radius; pass += 1) {
    const next = new Uint8Array(grown)
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const index = y * width + x
        if (grown[index]) continue
        if (
          (x > 0 && grown[index - 1]) ||
          (x < width - 1 && grown[index + 1]) ||
          (y > 0 && grown[index - width]) ||
          (y < height - 1 && grown[index + width])
        ) {
          next[index] = 1
        }
      }
    }
    grown = next
  }
  return grown
}

/** Labels each blob of connected ink with its own number, starting at 1. */
export function labelBlobs(
  grid: Uint8Array,
  width: number,
  height: number,
): { labels: Int32Array; count: number } {
  const labels = new Int32Array(width * height)
  const stack: number[] = []
  let count = 0

  for (let start = 0; start < grid.length; start += 1) {
    if (!grid[start] || labels[start]) continue
    count += 1
    labels[start] = count
    stack.push(start)
    while (stack.length > 0) {
      const index = stack.pop() as number
      const x = index % width
      const y = (index - x) / width
      // Four neighbours: a diagonal touch is still two marks, so ink is not glued
      // together by a corner.
      if (x > 0 && grid[index - 1] && !labels[index - 1]) {
        labels[index - 1] = count
        stack.push(index - 1)
      }
      if (x < width - 1 && grid[index + 1] && !labels[index + 1]) {
        labels[index + 1] = count
        stack.push(index + 1)
      }
      if (y > 0 && grid[index - width] && !labels[index - width]) {
        labels[index - width] = count
        stack.push(index - width)
      }
      if (y < height - 1 && grid[index + width] && !labels[index + width]) {
        labels[index + width] = count
        stack.push(index + width)
      }
    }
  }
  return { labels, count }
}

/** The tight box around every labelled blob, measured on the real ink, in one pass. */
function boxesOf(
  labels: Int32Array,
  ink: Uint8Array,
  width: number,
  height: number,
  count: number,
): ({ box: Box; pixels: number } | null)[] {
  const entries: ({ box: Box; pixels: number } | null)[] = new Array(count + 1).fill(null)
  const size = width * height
  for (let index = 0; index < size; index += 1) {
    const label = labels[index]
    if (!label || !ink[index]) continue
    const x = index % width
    const y = (index - x) / width
    const entry = entries[label]
    if (!entry) {
      entries[label] = { box: { left: x, right: x, top: y, bottom: y }, pixels: 1 }
      continue
    }
    entry.pixels += 1
    if (x < entry.box.left) entry.box.left = x
    if (x > entry.box.right) entry.box.right = x
    if (y < entry.box.top) entry.box.top = y
    if (y > entry.box.bottom) entry.box.bottom = y
  }
  return entries
}

/**
 * Guesses what a drawing is from its shape, its size and where it sits on the page.
 *
 * Deliberately simple and explainable: every guess has a sentence she could read.
 * A wrong guess costs one tap, so the rules can be blunt.
 */
export function describePart(box: Box, page: { width: number; height: number }): Omit<Part, 'box' | 'pixels'> {
  const width = box.right - box.left + 1
  const height = box.bottom - box.top + 1
  const aspect = width / Math.max(1, height)
  const pageShare = (width * height) / (page.width * page.height)
  const atBottom = box.bottom >= page.height * 0.94
  const tall = height >= page.height * 0.2

  // A whole landscape: most of the page, or a wide band along the bottom edge.
  if (pageShare > 0.45 || (atBottom && aspect > 2.2)) {
    return {
      kind: 'place',
      confidence: pageShare > 0.45 ? 'good' : 'maybe',
      reason: pageShare > 0.45 ? 'Big enough to be the whole place.' : 'A wide band along the bottom — looks like ground.',
    }
  }
  // People stand up: noticeably taller than they are wide.
  if (aspect < 0.72 && tall) {
    return {
      kind: 'person',
      confidence: aspect < 0.55 ? 'good' : 'maybe',
      reason: aspect < 0.55 ? 'Tall and thin, like someone standing.' : 'Taller than it is wide.',
    }
  }
  // Animals are long: a dog, a cat, a horse.
  if (aspect > 1.3 && height < page.height * 0.4) {
    return {
      kind: 'animal',
      confidence: aspect > 1.7 ? 'good' : 'maybe',
      reason: aspect > 1.7 ? 'Long and low, like an animal.' : 'Wider than it is tall.',
    }
  }
  return { kind: 'thing', confidence: 'maybe', reason: 'A shape of its own — a thing.' }
}

/**
 * Cuts a wide blob down its narrowest "waist" when it is clearly two things.
 *
 * Two people holding hands, or a person and a dog that touch, come back as one
 * blob. Rather than make her redraw with a gap, look for a column in the middle
 * that is nearly empty and cut there. Only one cut is made, and only when the
 * pinch is obvious, so a single drawing is never chopped by mistake.
 */
export function splitAtWaist(box: Box, ink: Uint8Array, width: number): Box[] {
  const partWidth = box.right - box.left + 1
  const partHeight = box.bottom - box.top + 1
  // Two figures side by side are roughly square overall, so a wide-box test alone
  // would miss them. The pinch test below is the real guard against cutting one
  // drawing, which is why this one can be generous.
  if (partWidth < partHeight * 0.7) return [box]

  const columns: number[] = []
  for (let x = box.left; x <= box.right; x += 1) {
    let count = 0
    for (let y = box.top; y <= box.bottom; y += 1) {
      if (ink[y * width + x]) count += 1
    }
    columns.push(count)
  }

  const from = Math.floor(columns.length * 0.28)
  const to = Math.ceil(columns.length * 0.72)
  let waist = -1
  let least = Infinity
  for (let index = from; index < to; index += 1) {
    if (columns[index] < least) {
      least = columns[index]
      waist = index
    }
  }
  if (waist < 0) return [box]

  const median = [...columns].sort((a, b) => a - b)[Math.floor(columns.length / 2)]
  // A real waist is a pinch: a fifth of a normal column, or an empty one.
  if (median > 0 && least > median * 0.22 && least > 2) return [box]

  const left: Box = { ...box, right: box.left + waist - 1 }
  const right: Box = { ...box, left: box.left + waist + 1 }
  if (left.right - left.left < 4 || right.right - right.left < 4) return [box]
  return [left, right]
}

/**
 * Finds every separate drawing on the page.
 *
 * Returns the biggest first so the cast she is most likely to want comes first.
 * Dust is dropped, and speckles that fall inside a larger drawing's box (the dot on
 * an "i", freckles) are treated as part of it rather than as their own thing.
 */
export function findParts(mask: Mask, options: FindOptions = {}): Part[] {
  const { gap = 1, minPixels = 40 } = options
  const { width, height } = mask
  const ink = inkGrid(mask)
  const bridged = closeGaps(ink, width, height, gap)
  // Labels come from the bridged grid so a dotted line stays one drawing; boxes are
  // measured on the real ink so a sprite is cropped tight.
  const { labels, count } = labelBlobs(bridged, width, height)

  const found = boxesOf(labels, ink, width, height, count).filter(
    (entry): entry is { box: Box; pixels: number } => Boolean(entry) && (entry as { pixels: number }).pixels >= minPixels,
  )

  // Speckles inside a bigger drawing are part of it.
  const big = found.filter((entry) => entry.pixels >= minPixels * 4)
  const kept = found.filter((entry) => {
    if (big.includes(entry)) return true
    const cx = (entry.box.left + entry.box.right) / 2
    const cy = (entry.box.top + entry.box.bottom) / 2
    return !big.some(
      (other) =>
        cx >= other.box.left &&
        cx <= other.box.right &&
        cy >= other.box.top &&
        cy <= other.box.bottom,
    )
  })

  const parts: Part[] = []
  for (const entry of kept) {
    for (const box of splitAtWaist(entry.box, ink, width)) {
      const pixels =
        box === entry.box
          ? entry.pixels
          : countInk(ink, width, box)
      if (pixels < minPixels) continue
      parts.push({ box, pixels, ...describePart(box, { width, height }) })
    }
  }

  return parts.sort((a, b) => b.pixels - a.pixels)
}

function countInk(ink: Uint8Array, width: number, box: Box): number {
  let pixels = 0
  for (let y = box.top; y <= box.bottom; y += 1) {
    for (let x = box.left; x <= box.right; x += 1) {
      if (ink[y * width + x]) pixels += 1
    }
  }
  return pixels
}

/** The label for a part she has not renamed yet. */
export function partLabel(kind: PartKind, index: number): string {
  const names: Record<PartKind, string> = {
    person: 'Person',
    animal: 'Animal',
    thing: 'Thing',
    place: 'Place',
  }
  return index === 0 ? names[kind] : `${names[kind]} ${index + 1}`
}

/** The next kind, for a one-tap "no, it's this" on the result card. */
export function nextKind(kind: PartKind): PartKind {
  const order: PartKind[] = ['person', 'animal', 'thing', 'place']
  return order[(order.indexOf(kind) + 1) % order.length]
}
