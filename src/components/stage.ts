/**
 * Drawing one posed drawing onto a canvas.
 *
 * Split out of `AnimStage` so the animator and "save this pose" use exactly the
 * same render — the picture she saves is the picture she sees. Canvas lives
 * here, never in `lib/` helpers.
 */

import {
  JOINTS,
  buildMesh,
  paperCells,
  solveRig,
  type Joint,
  type Mask,
  type Pose,
  type Rig,
  type SkinMesh,
  type Vec,
} from '../lib/rig'

export const STAGE = 640
const MARGIN = 0.06
/** Triangles overlap slightly, otherwise hairlines of paper show at the seams. */
const OVERLAP = 1.04
/**
 * How much each stiff piece is grown before it is painted.
 *
 * Neighbouring pieces turn away from each other at a joint, which would open a
 * wedge of background between them. Growing every piece a little makes the two
 * sides of a joint overlap, so the drawing stays sealed the way two overlapping
 * paper discs do. Inside one part the corners still line up exactly.
 */
const PAPER_OVERLAP = 1.16

/**
 * Paint order for the pieces: torso first, then out along each limb.
 *
 * A child part must sit on top of the joint it hangs from, otherwise the seam
 * shows as a gap. This mirrors the order the skeleton itself is built in, so the
 * two never disagree about what is in front.
 */
const BONE_ORDER_STAGE = [
  'spine',
  'neck',
  'head',
  'thighL',
  'shinL',
  'thighR',
  'shinR',
  'armL',
  'forearmL',
  'armR',
  'forearmR',
] as const

export type Layout = {
  bitmap: ImageBitmap
  box: { x: number; y: number; width: number; height: number }
  mesh: SkinMesh
  /** Where each mesh vertex sits on the bitmap, for texturing. */
  uvs: Vec[]
  rig: Rig
}

export function makeLayout(
  bitmap: ImageBitmap,
  rig: Rig,
  mask?: Mask | null,
  columns = 9,
  rows = 11,
): Layout {
  const span = STAGE * (1 - MARGIN * 2)
  const scale = Math.min(span / bitmap.width, span / bitmap.height)
  const width = bitmap.width * scale
  const height = bitmap.height * scale
  // Meshing only where the ink is keeps blank paper out of the rig: it has no
  // business being dragged around by a bone.
  const mesh = buildMesh(rig, columns, rows, mask)
  return {
    bitmap,
    box: { x: (STAGE - width) / 2, y: (STAGE - height) / 2, width, height },
    mesh,
    uvs: mesh.rest.map((point) => ({ x: point.x * bitmap.width, y: point.y * bitmap.height })),
    rig,
  }
}

export function canvasPoint(layout: Layout, point: Vec): Vec {
  return {
    x: layout.box.x + point.x * layout.box.width,
    y: layout.box.y + point.y * layout.box.height,
  }
}

/**
 * The square an actor occupies on the stage, before it is drawn.
 *
 * `paintActor` places the actor's square so that `y` is where the feet sit; this is
 * the same arithmetic, exposed so hit-testing and selection outlines agree with the
 * pixels instead of guessing a body-shaped box.
 */
export function actorBox(options: {
  stage: number
  x: number
  y: number
  scale: number
}): { left: number; top: number; size: number } {
  const size = options.stage * options.scale
  return {
    left: options.stage * options.x - size / 2,
    top: options.stage * options.y - size * 0.94,
    size,
  }
}

/** True when the point (in stage pixels) lands on the actor's visible drawing. */
export function actorHit(
  layout: Layout,
  options: { stage: number; x: number; y: number; scale: number },
  point: { x: number; y: number },
): boolean {
  const box = actorBox(options)
  if (
    point.x < box.left ||
    point.x > box.left + box.size ||
    point.y < box.top ||
    point.y > box.top + box.size
  ) {
    return false
  }
  // Inside the square: check the drawing itself, so the empty corners of a square
  // layout never steal a tap from the actor standing in front.
  const bitmapX = Math.round(((point.x - box.left) / box.size) * layout.bitmap.width)
  const bitmapY = Math.round(((point.y - box.top) / box.size) * layout.bitmap.height)
  const scratch = document.createElement('canvas')
  scratch.width = 1
  scratch.height = 1
  const probe = scratch.getContext('2d', { willReadFrequently: true })
  if (!probe) return true
  try {
    probe.drawImage(layout.bitmap, bitmapX, bitmapY, 1, 1, 0, 0, 1, 1)
    return probe.getImageData(0, 0, 1, 1).data[3] > 8
  } catch {
    // A drawing from another origin cannot be sampled; assume the square is the actor.
    return true
  }
}

/**
 * Draws one mesh triangle: solves the affine move from its texture triangle to
 * its posed position, then clips to that triangle and stamps the drawing.
 */
function drawTriangle(
  context: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  source: Vec[],
  target: Vec[],
  a: number,
  b: number,
  c: number,
  overlap = OVERLAP,
): void {
  const p0 = source[a]
  const p1 = source[b]
  const p2 = source[c]

  const centre = {
    x: (target[a].x + target[b].x + target[c].x) / 3,
    y: (target[a].y + target[b].y + target[c].y) / 3,
  }
  const grow = (point: Vec): Vec => ({
    x: centre.x + (point.x - centre.x) * overlap,
    y: centre.y + (point.y - centre.y) * overlap,
  })
  const q0 = grow(target[a])
  const q1 = grow(target[b])
  const q2 = grow(target[c])

  const ux = p1.x - p0.x
  const uy = p1.y - p0.y
  const vx = p2.x - p0.x
  const vy = p2.y - p0.y
  const det = ux * vy - vx * uy
  if (Math.abs(det) < 1e-9) return

  const Ux = q1.x - q0.x
  const Uy = q1.y - q0.y
  const Vx = q2.x - q0.x
  const Vy = q2.y - q0.y

  const m00 = (Ux * vy - Vx * uy) / det
  const m01 = (Vx * ux - Ux * vx) / det
  const m10 = (Uy * vy - Vy * uy) / det
  const m11 = (Vy * ux - Uy * vx) / det

  context.save()
  context.beginPath()
  context.moveTo(q0.x, q0.y)
  context.lineTo(q1.x, q1.y)
  context.lineTo(q2.x, q2.y)
  context.closePath()
  context.clip()
  context.setTransform(m00, m10, m01, m11, q0.x - (m00 * p0.x + m01 * p0.y), q0.y - (m10 * p0.x + m11 * p0.y))
  context.drawImage(bitmap, 0, 0)
  context.restore()
}

function drawBones(
  context: CanvasRenderingContext2D,
  layout: Layout,
  posed: Rig,
  active: Joint | null,
): void {
  const joints = {} as Record<Joint, Vec>
  for (const joint of JOINTS) joints[joint] = canvasPoint(layout, posed[joint])

  context.save()
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.lineWidth = 2
  context.strokeStyle = 'rgba(108, 77, 224, 0.9)'
  for (const bone of [
    ['hips', 'chest'],
    ['chest', 'neck'],
    ['neck', 'head'],
    ['shoulderL', 'elbowL'],
    ['elbowL', 'handL'],
    ['shoulderR', 'elbowR'],
    ['elbowR', 'handR'],
    ['hips', 'kneeL'],
    ['kneeL', 'footL'],
    ['hips', 'kneeR'],
    ['kneeR', 'footR'],
    ['shoulderL', 'shoulderR'],
  ] as [Joint, Joint][]) {
    context.beginPath()
    context.moveTo(joints[bone[0]].x, joints[bone[0]].y)
    context.lineTo(joints[bone[1]].x, joints[bone[1]].y)
    context.stroke()
  }
  for (const joint of JOINTS) {
    context.beginPath()
    context.arc(joints[joint].x, joints[joint].y, joint === active ? 11 : 6, 0, Math.PI * 2)
    context.fillStyle = joint === active ? '#e04f2b' : '#fffdf8'
    context.fill()
    context.lineWidth = 2
    context.strokeStyle = joint === active ? '#fffdf8' : 'rgba(108, 77, 224, 0.9)'
    context.stroke()
  }
  context.restore()
}

/**
 * Poses the rig, skins the mesh, and paints every triangle.
 *
 * `useBones: false` paints the flat drawing moved as one piece, which is what
 * whole-image motions and bone-less drawings need.
 */
export function paintPose(
  context: CanvasRenderingContext2D,
  layout: Layout,
  pose: Pose,
  options: { useBones: boolean; showBones: boolean; active?: Joint | null },
): void {
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, STAGE, STAGE)

  const posed = solveRig(layout.rig, pose)

  if (!options.useBones) {    // No skeleton: draw the whole bitmap where the pose moved its box.
    const origin = canvasPoint(layout, { x: 0, y: 0 })
    const hips = canvasPoint(layout, posed.hips)
    const restHips = canvasPoint(layout, layout.rig.hips)
    const dx = hips.x - restHips.x
    const dy = hips.y - restHips.y
    const centreX = layout.box.x + layout.box.width / 2
    const centreY = layout.box.y + layout.box.height / 2

    context.save()
    context.translate(centreX + dx, centreY + dy)
    context.scale(pose.flip, pose.squash)
    context.translate(-centreX, -centreY)
    context.drawImage(layout.bitmap, origin.x, origin.y, layout.box.width, layout.box.height)
    context.restore()
    return
  }

  // Cut-out animation: every stiff piece of the drawing swings with one bone.
  // Nothing is bent, so nothing can smear.
  const cells = paperCells(layout.mesh, layout.rig, posed)
  // Back to front, parent before child: a shoulder piece overlaps the torso, and
  // an upper arm overlaps the forearm it hangs from.
  const order = BONE_ORDER_STAGE
  cells.sort((a, b) => order.indexOf(a.bone) - order.indexOf(b.bone))

  for (const cell of cells) {
    // The bitmap corner for each of the four points, then the posed quad.
    const source = cell.corners.map((index) => layout.uvs[index])
    const points = cell.posed.map((point) => canvasPoint(layout, point))
    drawTriangle(context, layout.bitmap, source, points, 0, 1, 2, PAPER_OVERLAP)
    drawTriangle(context, layout.bitmap, source, points, 0, 2, 3, PAPER_OVERLAP)
  }
  if (options.showBones) drawBones(context, layout, posed, options.active ?? null)
}

/** Renders the posed drawing to a flat PNG, transparent around the edges. */
export async function poseToPng(layout: Layout, pose: Pose): Promise<Blob> {
  const canvas = document.createElement('canvas')
  canvas.width = STAGE
  canvas.height = STAGE
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is not available')
  paintPose(context, layout, pose, { useBones: true, showBones: false })
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not save the pose')
  return blob
}

/**
 * Builds a pointing-down layout, for a character sharing a stage.
 *
 * `paintPose` centres the drawing in a square and expects the canvas origin at 0,0,
 * which is right for the solo animator but wrong for a scene: an actor has to stand
 * at its own spot. Rather than fork the skinning code, the canvas is moved under it
 * with a transform before painting.
 */
export function makeActorLayout(bitmap: ImageBitmap, rig: Rig): Layout {
  return makeLayout(bitmap, rig)
}

/**
 * Draws one actor onto a shared canvas.
 *
 * `paintPose` clears its canvas and sets absolute transforms per triangle, so an
 * actor cannot be painted straight into a scene: it would erase the actors before
 * it. Each actor is painted into one reused offscreen square and then stamped onto
 * the scene, which keeps every bit of the skinning maths untouched.
 *
 * `x`/`y` are fractions of the stage and `y` is where the feet go, so every actor
 * stands on the same floor no matter how big it is drawn.
 */
export function paintActor(
  context: CanvasRenderingContext2D,
  scratch: HTMLCanvasElement,
  layout: Layout,
  pose: Pose,
  options: {
    stage: number
    x: number
    y: number
    scale: number
    facing: 1 | -1
    useBones: boolean
  },
): void {
  const scratchContext = scratch.getContext('2d')
  if (!scratchContext) return

  paintPose(scratchContext, layout, pose, { useBones: options.useBones, showBones: false })

  const size = options.stage * options.scale
  const left = options.stage * options.x - size / 2
  // 0.94 is where the feet sit inside the square stage layout.
  const top = options.stage * options.y - size * 0.94

  context.save()
  context.translate(left, top)
  context.scale(size / STAGE, size / STAGE)
  if (options.facing === -1) {
    // Mirror around the middle of the actor's own square, so it stays in place.
    context.translate(STAGE, 0)
    context.scale(-1, 1)
  }
  context.drawImage(scratch, 0, 0)
  context.restore()
}


/**
 * Reads a sprite into a small alpha mask for shape measuring.
 *
 * 160 px is plenty to find a head and feet, and keeps the scan cheap on a phone.
 */
export async function maskOfSprite(source: Blob, side = 160): Promise<Mask> {
  const bitmap = await createImageBitmap(source)
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Canvas is not available')
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const image = context.getImageData(0, 0, width, height)
  return { data: image.data, width, height }
}

