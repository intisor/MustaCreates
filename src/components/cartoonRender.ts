/**
 * Drawing a cartoon. One renderer, three consumers.
 *
 * The interactive stage, the filmstrip thumbnails and any future export all call
 * these functions, so what she sees while editing is exactly what she gets. Nothing
 * in here knows about React.
 *
 * Everything is a fraction of `size`, so the same code paints a 96 px thumbnail and
 * a 1080 px frame. Text is laid out with the pure helpers in `lib/wrap.ts`, which
 * keeps the wrapping rules unit tested in Node.
 */

import type { Cartoon, Shot } from '../lib/cartoon'
import { shotAtTime, speakingLines } from '../lib/cartoon'
import { motionByName, poseAt, resolveActorMotion, type Move } from '../lib/motions'
import { limbOnlyPose } from '../lib/rig'
import { backgroundByName, type BackgroundName } from '../lib/scene'
import { fitText } from '../lib/wrap'
import { paintActor, STAGE, type Layout } from './stage'
import type { ActorAsset } from './actorAssets'

export type ActorLookup = (characterId: string) => ActorAsset | undefined

const INK = '#1b1726'
const FONT = '"Segoe UI", ui-rounded, system-ui, -apple-system, sans-serif'

type Painter = {
  ctx: CanvasRenderingContext2D
  size: number
  /** One unit is 1/640 of the frame, so a phone and a printout look the same. */
  u: number
}

function painter(ctx: CanvasRenderingContext2D, size: number): Painter {
  return { ctx, size, u: size / 640 }
}

/* ------------------------------------------------------------------ */
/* Backdrop                                                            */
/* ------------------------------------------------------------------ */

function gradient(ctx: CanvasRenderingContext2D, size: number, name: BackgroundName): CanvasGradient {
  const g = ctx.createLinearGradient(0, 0, 0, size)
  switch (name) {
    case 'sky':
      g.addColorStop(0, '#cfe9ff')
      g.addColorStop(0.62, '#eaf6ff')
      g.addColorStop(1, '#d8f0cf')
      break
    case 'night':
      g.addColorStop(0, '#241f3d')
      g.addColorStop(0.6, '#3a3160')
      g.addColorStop(1, '#4b4276')
      break
    case 'grass':
      g.addColorStop(0, '#e9f7dc')
      g.addColorStop(0.55, '#cdeab4')
      g.addColorStop(1, '#a8d98a')
      break
    case 'sea':
      g.addColorStop(0, '#d9f1ff')
      g.addColorStop(0.55, '#a9dcf5')
      g.addColorStop(1, '#6cc3e8')
      break
    case 'space':
      g.addColorStop(0, '#4a3f7a')
      g.addColorStop(0.55, '#241f3d')
      g.addColorStop(1, '#14111f')
      break
    default:
      g.addColorStop(0, '#fffaf2')
      g.addColorStop(1, '#fdf8f0')
  }
  return g
}

/** A few painted marks, so the backdrop reads as a place rather than a colour. */
function scenery(p: Painter, name: BackgroundName): void {
  const { ctx, size: s, u } = p
  const ink = backgroundByName(name).ink
  ctx.save()
  if (name === 'night' || name === 'space') {
    ctx.fillStyle = name === 'space' ? '#fff6e8' : '#ffp'
    ctx.fillStyle = '#fff6e8'
    for (let i = 0; i < 26; i += 1) {
      // Deterministic, so stars never twinkle between thumbnails and the stage.
      const x = ((i * 97) % 100) / 100
      const y = ((i * 61) % 62) / 100
      const r = (i % 3 === 0 ? 1.6 : 0.9) * u
      ctx.globalAlpha = 0.85
      ctx.beginPath()
      ctx.arc(x * s, y * s, r, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    ctx.fillStyle = name === 'night' ? '#fff3d6' : '#e8e2ff'
    ctx.beginPath()
    ctx.arc(s * 0.78, s * 0.2, 34 * u, 0, Math.PI * 2)
    ctx.fill()
    // The moon's shade, cut with the same colour as the sky behind it.
    ctx.globalCompositeOperation = 'destination-out'
    ctx.beginPath()
    ctx.arc(s * 0.74, s * 0.17, 30 * u, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalCompositeOperation = 'source-over'
    ctx.fillStyle = name === 'night' ? '#fff3d6' : '#e8e2ff'
    ctx.beginPath()
    ctx.arc(s * 0.78, s * 0.2, 34 * u, 0, Math.PI * 2)
    ctx.globalAlpha = 0.16
    ctx.fill()
    ctx.globalAlpha = 1
  } else if (name !== 'paper') {
    // Clouds, two soft lumps.
    ctx.fillStyle = 'rgba(255,255,255,0.82)'
    const cloud = (cx: number, cy: number, scale: number) => {
      ctx.beginPath()
      ctx.arc(cx, cy, 26 * u * scale, 0, Math.PI * 2)
      ctx.arc(cx + 24 * u * scale, cy + 6 * u * scale, 19 * u * scale, 0, Math.PI * 2)
      ctx.arc(cx - 22 * u * scale, cy + 8 * u * scale, 16 * u * scale, 0, Math.PI * 2)
      ctx.fill()
    }
    cloud(s * 0.22, s * 0.18, 1.1)
    cloud(s * 0.72, s * 0.27, 0.8)
  }

  // A ground line, so actors stand on something.
  if (name !== 'space') {
    ctx.globalAlpha = 0.14
    ctx.fillStyle = ink
    ctx.beginPath()
    ctx.ellipse(s * 0.5, s * 0.97, s * 0.58, s * 0.028, 0, 0, Math.PI * 2)
    ctx.fill()
    ctx.globalAlpha = 1
  }
  ctx.restore()
}

export function paintBackdrop(ctx: CanvasRenderingContext2D, size: number, name: BackgroundName): void {
  const p = painter(ctx, size)
  ctx.save()
  ctx.fillStyle = gradient(ctx, size, name)
  ctx.fillRect(0, 0, size, size)
  scenery(p, name)
  ctx.restore()
}

/* ------------------------------------------------------------------ */
/* Speech bubble                                                       */
/* ------------------------------------------------------------------ */

export type Bubble = {
  id: string
  text: string
  /** Tail target in frame fractions, or null for a narrator box. */
  tail: { x: number; y: number } | null
}

/** Every bubble a shot shows, in the order they were written. */
export function bubblesOf(shot: Shot): Bubble[] {
  const actorById = new Map(shot.actors.map((actor) => [actor.id, actor]))
  return speakingLines(shot)
    .map((line) => {
      const text = line.text.trim()
      if (!text) return null
      const speaker = line.speakerId ? actorById.get(line.speakerId) : undefined
      return {
        id: line.id,
        text,
        tail: speaker ? { x: speaker.x, y: speaker.y - speaker.scale * 0.9 } : null,
      }
    })
    .filter((bubble): bubble is Bubble => bubble !== null)
}

type Box = { left: number; top: number; width: number; height: number }

const rectOf = (box: Box) => ({
  left: box.left,
  top: box.top,
  right: box.left + box.width,
  bottom: box.top + box.height,
})

const overlap = (a: Box, b: Box, pad = 0): boolean => {
  const one = rectOf(a)
  const two = rectOf(b)
  return (
    one.left < two.right + pad &&
    one.right > two.left - pad &&
    one.top < two.bottom + pad &&
    one.bottom > two.top - pad
  )
}

/** Where a bubble wants to sit, before the other bubbles are considered. */
function boxFor(
  size: number,
  bubble: Bubble,
  fitted: ReturnType<typeof fitText>,
  paddingX: number,
  paddingY: number,
  maxTextWidth: number,
  measure: (text: string, fontSize: number) => number,
): Box {
  const textWidth = Math.min(
    maxTextWidth,
    Math.max(...fitted.lines.map((line) => measure(line, fitted.size)), fitted.size * 2),
  )
  const width = textWidth + paddingX * 2
  const height = fitted.lines.length * fitted.step + paddingY * 2
  const u = size / 640
  const margin = 14 * u
  const anchorX = bubble.tail ? bubble.tail.x * size : size * 0.5
  const anchorY = bubble.tail ? bubble.tail.y * size : size * 0.22
  return {
    left: Math.min(size - margin - width, Math.max(margin, anchorX - width / 2)),
    top: Math.min(size - margin - height, Math.max(margin, anchorY - height - 14 * u)),
    width,
    height,
  }
}

/** One bubble, already measured and positioned, ready to be painted. */
export type PlacedBubble = {
  bubble: Bubble
  box: Box
  fitted: ReturnType<typeof fitText>
  font: string
}

/**
 * Works out where every bubble goes, without painting anything.
 *
 * Bubbles take turns from the bottom of the stage upwards: the first sits above its
 * speaker, and each later one steps higher until it finds clear space. That is what
 * keeps a four-way conversation readable instead of a pile of white rectangles.
 *
 * Kept pure — it takes a measuring function instead of a canvas — so the "no two
 * bubbles overlap" promise is unit tested rather than eyeballed.
 */
export function layoutBubbles(
  size: number,
  bubbles: Bubble[],
  measure: (text: string, fontSize: number) => number,
): PlacedBubble[] {
  const u = size / 640
  const paddingX = 16 * u
  const paddingY = 12 * u
  const maxWidth = size * 0.58
  const maxTextWidth = maxWidth - paddingX * 2
  const maxTextHeight = size * 0.26
  const placed: Box[] = []
  const result: PlacedBubble[] = []

  for (const bubble of bubbles) {
    // Bigger first bubble, smaller follow-ups: the main line keeps the stage.
    const base = placed.length === 0 ? 21 * u : 17 * u
    const sizes = [base, base * 0.92, base * 0.84, base * 0.76, base * 0.7]
    const fitted = fitText(bubble.text, measure, maxTextWidth, maxTextHeight, sizes, 1.32)
    const font = `700 ${fitted.size}px ${FONT}`
    const box = boxFor(size, bubble, fitted, paddingX, paddingY, maxTextWidth, measure)

    // Step upwards until this box clears everything already placed.
    let attempts = 0
    while (placed.some((other) => overlap(box, other, 8 * u)) && attempts < 8) {
      const shift = box.height + 10 * u
      // At the very top there is nowhere left to go; nudging sideways is worse than
      // a slight overlap, so stop and let it sit.
      if (box.top - shift < 14 * u) break
      box.top -= shift
      attempts += 1
    }
    placed.push(box)
    result.push({ bubble, box, fitted, font })
  }

  return result
}

/** Paints every bubble in the shot. */
export function paintBubbles(ctx: CanvasRenderingContext2D, size: number, shot: Shot): void {
  const bubbles = bubblesOf(shot)
  if (bubbles.length === 0) return

  const u = size / 640
  const paddingX = 16 * u
  const paddingY = 12 * u
  const laid = layoutBubbles(size, bubbles, (text, fontSize) => {
    ctx.font = `700 ${fontSize}px ${FONT}`
    return ctx.measureText(text).width
  })

  for (const { bubble, box, fitted, font } of laid) {
    drawOne(ctx, size, bubble, box, fitted, font, paddingX, paddingY)
  }
}

function drawOne(
  ctx: CanvasRenderingContext2D,
  size: number,
  bubble: Bubble,
  box: Box,
  fitted: ReturnType<typeof fitText>,
  font: string,
  paddingX: number,
  paddingY: number,
): void {
  const u = size / 640
  const radius = Math.min(18 * u, box.height / 2)
  const { left, top, width: boxWidth, height: boxHeight } = box
  ctx.save()

  if (bubble.tail) {
    const anchorX = bubble.tail.x * size
    const tailX = Math.min(left + boxWidth - 22 * u, Math.max(left + 22 * u, anchorX))
    const tailBottom = top + boxHeight
    ctx.beginPath()
    ctx.moveTo(tailX - 11 * u, tailBottom - 2 * u)
    ctx.lineTo(tailX + 11 * u, tailBottom - 2 * u)
    ctx.lineTo(tailX + 2 * u, tailBottom + 18 * u)
    ctx.closePath()
    ctx.fillStyle = '#ffffff'
    ctx.strokeStyle = INK
    ctx.lineWidth = 2.4 * u
    ctx.fill()
    ctx.stroke()
  }

  ctx.beginPath()
  ctx.moveTo(left + radius, top)
  ctx.lineTo(left + boxWidth - radius, top)
  ctx.quadraticCurveTo(left + boxWidth, top, left + boxWidth, top + radius)
  ctx.lineTo(left + boxWidth, top + boxHeight - radius)
  ctx.quadraticCurveTo(left + boxWidth, top + boxHeight, left + boxWidth - radius, top + boxHeight)
  ctx.lineTo(left + radius, top + boxHeight)
  ctx.quadraticCurveTo(left, top + boxHeight, left, top + boxHeight - radius)
  ctx.lineTo(left, top + radius)
  ctx.quadraticCurveTo(left, top, left + radius, top)
  ctx.closePath()
  ctx.fillStyle = '#ffffff'
  ctx.fill()
  ctx.strokeStyle = INK
  ctx.lineWidth = 2.4 * u
  if (!bubble.tail) ctx.setLineDash([7 * u, 5 * u])
  ctx.stroke()
  ctx.setLineDash([])

  ctx.fillStyle = INK
  ctx.font = font
  ctx.textBaseline = 'top'
  ctx.textAlign = 'left'
  fitted.lines.forEach((line, index) => {
    ctx.fillText(line, left + paddingX, top + paddingY + index * fitted.step)
  })
  ctx.restore()
}

/* ------------------------------------------------------------------ */
/* Shot and frame                                                      */
/* ------------------------------------------------------------------ */

export type RenderOptions = {
  /** A per-actor vertical offset, so a crowded stage does not move in lockstep. */
  stagger?: boolean
  /** Her own drawn backdrops, by id. Wins over the named `background`. */
  backdrops?: Map<string, HTMLImageElement>
  /** The moves she invented, by id. An actor with one plays it. */
  moves?: Map<string, Move>
}

export function renderShot(
  ctx: CanvasRenderingContext2D,
  size: number,
  shot: Shot,
  lookup: ActorLookup,
  scratch: HTMLCanvasElement,
  timeMs = 0,
  options: RenderOptions = {},
): void {
  ctx.save()
  const drawn = shot.backdropId ? options.backdrops?.get(shot.backdropId) : undefined
  if (drawn && drawn.complete && drawn.naturalWidth > 0) {
    // Fills the square, centre-cropped: a backdrop is a place, not a sticker.
    ctx.drawImage(drawn, 0, 0, size, size)
  } else {
    paintBackdrop(ctx, size, shot.background)
  }

  const seconds = timeMs / 1000
  const ordered = [...shot.actors].sort((a, b) => a.y - b.y)
  ordered.forEach((actor, index) => {
    const asset = lookup(actor.characterId)
    if (!asset?.layout) return
    // A prop is furniture: it never gets a skeleton or an animation, whatever
    // motion a copied record happens to carry.
    if (actor.kind === 'prop') {
      paintActor(ctx, scratch, asset.layout, poseAt('idle', 0), {
        stage: size,
        x: actor.x,
        y: actor.y,
        scale: actor.scale,
        facing: actor.facing,
        useBones: false,
      })
      return
    }
    const offset = options.stagger === false ? 0 : index * 0.37
    const doing = resolveActorMotion(actor, seconds + offset, options.moves)
    const motion = motionByName(doing.motion)
    // Whole-image motions never need a skeleton, even when one is fitted.
    const useBones = motion.kind === 'bones' && asset.hasBones
    const rawPose = poseAt(doing.motion, doing.seconds)
    paintActor(ctx, scratch, asset.layout, useBones ? limbOnlyPose(rawPose) : rawPose, {
      stage: size,
      x: actor.x,
      y: actor.y,
      scale: actor.scale,
      facing: actor.facing,
      useBones,
    })
  })

  paintBubbles(ctx, size, shot)
  ctx.restore()
}

/** Paints whichever shot is showing at `timeMs` in the whole cartoon. */
export function renderCartoonFrame(
  ctx: CanvasRenderingContext2D,
  size: number,
  cartoon: Cartoon,
  lookup: ActorLookup,
  scratch: HTMLCanvasElement,
  timeMs: number,
  options: RenderOptions = {},
): { shot: Shot; index: number } {
  const { shot, index, into } = shotAtTime(cartoon, timeMs)
  renderShot(ctx, size, shot, lookup, scratch, into, options)
  return { shot, index }
}

/**
 * Draws one actor's selection outline, in the same square `paintActor` used.
 *
 * Kept here, next to the painting, so the ring can never drift away from the drawing.
 */
export function paintSelection(
  ctx: CanvasRenderingContext2D,
  size: number,
  actorId: string,
  shot: Shot,
): void {
  const actor = shot.actors.find((item) => item.id === actorId)
  if (!actor) return
  const box = size * actor.scale
  const left = size * actor.x - box / 2
  const top = size * actor.y - box * 0.94
  ctx.save()
  ctx.strokeStyle = '#e04f2b'
  ctx.lineWidth = Math.max(1.5, (size / 640) * 2.5)
  ctx.setLineDash([(size / 640) * 9, (size / 640) * 7])
  ctx.beginPath()
  ctx.ellipse(left + box / 2, top + box * 0.94, box * 0.42, box * 0.1, 0, 0, Math.PI * 2)
  ctx.stroke()
  ctx.restore()
}

/** The reusable 640 px square that `paintActor` stamps from. */
export function makeScratch(): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = STAGE
  canvas.height = STAGE
  return canvas
}

export type { Layout }
