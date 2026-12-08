import type { Character } from '../types'
import { DEFAULT_RIG } from './rig'

/**
 * Two friends who are already drawn.
 *
 * The app makes cartoons, so the first thing it must never do is ask her to draw
 * before anything happens. These are painted on a canvas the moment she says "make
 * a cartoon": real drawings, with real ink for the skinning mesh to hold on to, and
 * a skeleton already fitted so they can dance straight away. She can redraw either
 * one later, or ignore them and draw her own.
 *
 * The friends are painted to `DEFAULT_RIG`'s proportions on purpose — head at 0.14,
 * hips at 0.54, feet at 0.94 of the drawing — so the same skeleton works for both,
 * and no shape-guessing has to run before the first cartoon plays.
 */

const WIDTH = 420
const HEIGHT = 600

type Palette = {
  name: string
  shirt: string
  skin: string
  hair: string
  shoe: string
}

export const FRIENDS: Palette[] = [
  { name: 'Pip', shirt: '#f2778a', skin: '#f3c9a6', hair: '#3b2f45', shoe: '#5b4a63' },
  { name: 'Mika', shirt: '#5cc0e8', skin: '#e2ac82', hair: '#53392c', shoe: '#3f5b6b' },
]

/** Draws one friend onto a transparent canvas, in canvas pixels. */
function paintFriend(context: CanvasRenderingContext2D, palette: Palette): void {
  const x = (fraction: number) => fraction * WIDTH
  const y = (fraction: number) => fraction * HEIGHT
  const limb = 0.062 * HEIGHT

  context.clearRect(0, 0, WIDTH, HEIGHT)
  context.lineCap = 'round'
  context.lineJoin = 'round'

  // Legs, then shoes, so the shoes sit on top of the leg ends.
  context.strokeStyle = palette.skin
  context.lineWidth = limb
  context.beginPath()
  context.moveTo(x(0.462), y(0.56))
  context.lineTo(x(0.425), y(0.885))
  context.moveTo(x(0.538), y(0.56))
  context.lineTo(x(0.575), y(0.885))
  context.stroke()

  context.fillStyle = palette.shoe
  for (const foot of [0.418, 0.582]) {
    context.beginPath()
    context.ellipse(x(foot), y(0.912), limb * 0.62, limb * 0.42, 0, 0, Math.PI * 2)
    context.fill()
  }

  // Arms, held a little away from the body so each one has its own bones.
  context.strokeStyle = palette.skin
  context.lineWidth = limb * 0.92
  context.beginPath()
  context.moveTo(x(0.428), y(0.33))
  context.lineTo(x(0.305), y(0.565))
  context.moveTo(x(0.572), y(0.33))
  context.lineTo(x(0.695), y(0.565))
  context.stroke()

  // Body: a simple smock, which reads as clothes without drawing a costume.
  context.fillStyle = palette.shirt
  context.beginPath()
  context.moveTo(x(0.5), y(0.238))
  context.quadraticCurveTo(x(0.6), y(0.27), x(0.594), y(0.4))
  context.quadraticCurveTo(x(0.61), y(0.55), x(0.575), y(0.585))
  context.lineTo(x(0.425), y(0.585))
  context.quadraticCurveTo(x(0.39), y(0.55), x(0.406), y(0.4))
  context.quadraticCurveTo(x(0.4), y(0.27), x(0.5), y(0.238))
  context.fill()

  // Head, hair, then a face: the parts that make it a person rather than a shape.
  context.fillStyle = palette.skin
  context.beginPath()
  context.arc(x(0.5), y(0.145), 0.092 * HEIGHT, 0, Math.PI * 2)
  context.fill()

  context.fillStyle = palette.hair
  context.beginPath()
  context.arc(x(0.5), y(0.138), 0.096 * HEIGHT, Math.PI * 1.04, Math.PI * 1.96)
  context.quadraticCurveTo(x(0.6), y(0.09), x(0.5), y(0.072))
  context.quadraticCurveTo(x(0.4), y(0.09), x(0.404), y(0.138))
  context.fill()

  context.fillStyle = '#2b2438'
  for (const eye of [0.472, 0.528]) {
    context.beginPath()
    context.arc(x(eye), y(0.148), 0.011 * HEIGHT, 0, Math.PI * 2)
    context.fill()
  }

  context.strokeStyle = '#2b2438'
  context.lineWidth = 0.008 * HEIGHT
  context.beginPath()
  context.arc(x(0.5), y(0.166), 0.034 * HEIGHT, Math.PI * 0.16, Math.PI * 0.84)
  context.stroke()
}

/** A finished friend: a sticker plus the skeleton that makes it move. */
export async function makeFriend(palette: Palette): Promise<Character | null> {
  const canvas = document.createElement('canvas')
  canvas.width = WIDTH
  canvas.height = HEIGHT
  const context = canvas.getContext('2d')
  if (!context) return null

  paintFriend(context, palette)

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/png'),
  )
  if (!blob) return null

  const now = Date.now()

  return {
    id: crypto.randomUUID(),
    name: palette.name,
    age: '',
    powers: '',
    fear: '',
    notes: '',
    sprite: blob,
    // Drawn to this skeleton's proportions, so it is a true fit rather than a
    // guess — and the very first cartoon can dance without a "fit bones" tap.
    rig: DEFAULT_RIG,
    createdAt: now,
    updatedAt: now,
  }
}

/** Two friends, ready for a stage. */
export async function makeFriendPair(): Promise<Character[]> {
  const made = await Promise.all(FRIENDS.map((palette) => makeFriend(palette)))
  return made.filter((friend): friend is Character => Boolean(friend))
}
