/**
 * Pure helpers for the in-app sketch pad.
 *
 * No canvas here, so the stroke maths can be tested in Node.
 */

export type Point = {
  x: number
  y: number
}

/**
 * A colour pen, like the one in Samsung Notes: a wide set of ready colours,
 * no picker to fiddle with, so a drawing can be coloured in quickly.
 */
export const SKETCH_COLORS = [
  { value: '#1b1726', name: 'ink' },
  { value: '#5b5568', name: 'graphite' },
  { value: '#c0392b', name: 'brick' },
  { value: '#e04f2b', name: 'coral' },
  { value: '#f08a24', name: 'orange' },
  { value: '#ffc24b', name: 'gold' },
  { value: '#b9d84a', name: 'lime' },
  { value: '#22a06b', name: 'leaf' },
  { value: '#17b8a6', name: 'teal' },
  { value: '#35a7f0', name: 'sky' },
  { value: '#2f5bd8', name: 'blue' },
  { value: '#6c4de0', name: 'violet' },
  { value: '#8e44ad', name: 'plum' },
  { value: '#f06292', name: 'pink' },
  { value: '#d94f8a', name: 'rose' },
  { value: '#c98b5e', name: 'sand' },
]

export const SKETCH_SIZES = [
  { value: 8, name: 'thin' },
  { value: 16, name: 'medium' },
  { value: 28, name: 'thick' },
]

/**
 * Dots between two pointer samples, close enough together that a fast swipe
 * still draws one unbroken line (a finger can jump 60px between frames).
 * The last dot is always the pointer position, so the stroke ends exactly on it.
 */
export function strokeDots(from: Point, to: Point, spacing: number = 2): Point[] {
  const gap = Math.hypot(to.x - from.x, to.y - from.y)
  const step = Math.max(1, Math.min(spacing, gap) || 1)
  const count = Math.max(1, Math.ceil(gap / step))
  const dots: Point[] = []
  for (let index = 1; index <= count; index += 1) {
    dots.push({
      x: from.x + ((to.x - from.x) * index) / count,
      y: from.y + ((to.y - from.y) * index) / count,
    })
  }
  return dots
}

/**
 * A stylus reports how hard it is pressed; a finger and a mouse always report
 * a flat half press, so they keep one steady line width.
 */
export function pressureOf(pointerType: string, pressure: number): number {
  if (pointerType !== 'pen') return 0.5
  return Number.isFinite(pressure) && pressure > 0 ? Math.min(1, pressure) : 0.5
}

/**
 * Dab width for one sample. Half pressure draws exactly the chosen pen size,
 * a light touch is fine (0.55x) and a firm press is bold (1.45x) — the pressure
 * line she liked in Samsung Notes.
 */
export function penWidth(base: number, pressure: number): number {
  const press = Number.isFinite(pressure) ? Math.min(1, Math.max(0, pressure)) : 0.5
  return base * (0.55 + 0.9 * press)
}
