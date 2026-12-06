/**
 * The skeleton behind the animation studio.
 *
 * A rig is 14 dots in unit space (0..1 across the character's drawing), wired
 * into 11 bones. Posing a rig only rotates bones, so it is cheap and never
 * changes the shape of the drawing — the mesh in `buildMesh` is what bends.
 *
 * Pure maths, no canvas, so all of it runs in Node tests.
 */

export type Point = {
  x: number
  y: number
}

export const JOINTS = [
  'hips',
  'chest',
  'neck',
  'head',
  'shoulderL',
  'elbowL',
  'handL',
  'shoulderR',
  'elbowR',
  'handR',
  'kneeL',
  'footL',
  'kneeR',
  'footR',
] as const

export type Joint = (typeof JOINTS)[number]

export type Rig = Record<Joint, Point>

/** Bone = a segment that rotates around its `from` joint, children included. */
export const BONES = [
  { name: 'spine', from: 'hips', to: 'chest' },
  { name: 'neck', from: 'chest', to: 'neck' },
  { name: 'head', from: 'neck', to: 'head' },
  { name: 'armL', from: 'shoulderL', to: 'elbowL' },
  { name: 'forearmL', from: 'elbowL', to: 'handL' },
  { name: 'armR', from: 'shoulderR', to: 'elbowR' },
  { name: 'forearmR', from: 'elbowR', to: 'handR' },
  { name: 'thighL', from: 'hips', to: 'kneeL' },
  { name: 'shinL', from: 'kneeL', to: 'footL' },
  { name: 'thighR', from: 'hips', to: 'kneeR' },
  { name: 'shinR', from: 'kneeR', to: 'footR' },
] as const

export type Bone = (typeof BONES)[number]['name']

/** Which joints hang below a joint, so rotating a bone carries them along. */
const CHILDREN: Record<Joint, Joint[]> = {
  hips: ['chest', 'kneeL', 'kneeR'],
  chest: ['neck', 'shoulderL', 'shoulderR'],
  neck: ['head'],
  head: [],
  shoulderL: ['elbowL'],
  elbowL: ['handL'],
  handL: [],
  shoulderR: ['elbowR'],
  elbowR: ['handR'],
  handR: [],
  kneeL: ['footL'],
  footL: [],
  kneeR: ['footR'],
  footR: [],
}

/**
 * A humanoid placed over a drawing: head above a short neck, arms hanging at
 * the sides and feet at the bottom of the sticker. She can drag any dot.
 */
export const DEFAULT_RIG: Rig = {
  hips: { x: 0.5, y: 0.54 },
  chest: { x: 0.5, y: 0.34 },
  neck: { x: 0.5, y: 0.25 },
  head: { x: 0.5, y: 0.14 },
  shoulderL: { x: 0.37, y: 0.35 },
  elbowL: { x: 0.3, y: 0.47 },
  handL: { x: 0.27, y: 0.59 },
  shoulderR: { x: 0.63, y: 0.35 },
  elbowR: { x: 0.7, y: 0.47 },
  handR: { x: 0.73, y: 0.59 },
  kneeL: { x: 0.44, y: 0.74 },
  footL: { x: 0.42, y: 0.94 },
  kneeR: { x: 0.56, y: 0.74 },
  footR: { x: 0.58, y: 0.94 },
}

export type Pose = {
  angles: Partial<Record<Bone, number>>
  /** Whole-body drift, in the same unit space as the rig. */
  dx: number
  dy: number
  /** 1 = normal height; below 1 is a squat, above 1 a stretch. */
  squash: number
  /** 1 = normal width; sliding through 0 reads as a spin. */
  flip: number
}

export function restPose(): Pose {
  return { angles: {}, dx: 0, dy: 0, squash: 1, flip: 1 }
}

/** A rig stored with a character may be old or damaged; only take a full one. */
export function readRig(value: unknown): Rig | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Record<string, unknown>
  const rig = {} as Rig
  for (const name of JOINTS) {
    const point = source[name] as { x?: unknown; y?: unknown } | undefined
    if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null
    rig[name] = { x: Number(point.x), y: Number(point.y) }
  }
  return rig
}

/** True where a pixel is ink, so the silhouette can be measured. */
export type Mask = {
  data: Uint8ClampedArray
  width: number
  height: number
}

/** The widest run of ink per row, and the overall box it lives in. */
export type Silhouette = {
  /** Left and right ink edge for each row, or null when the row is empty. */
  rows: ({ left: number; right: number } | null)[]
  top: number
  bottom: number
  left: number
  right: number
}

/**
 * Measures the drawing row by row: where the ink starts and stops.
 *
 * This is how the studio guesses a skeleton. It is plain scanning, not a model,
 * so it is instant, offline and works on any sticker.
 */
export function measureSilhouette(mask: Mask, minAlpha = 24): Silhouette | null {
  const { data, width, height } = mask
  const rows: Silhouette['rows'] = []
  let top = -1
  let bottom = -1
  let left = width
  let right = -1

  for (let y = 0; y < height; y += 1) {
    let rowLeft = -1
    let rowRight = -1
    for (let x = 0; x < width; x += 1) {
      if (data[(y * width + x) * 4 + 3] > minAlpha) {
        if (rowLeft < 0) rowLeft = x
        rowRight = x
      }
    }
    if (rowLeft < 0) {
      rows.push(null)
      continue
    }
    rows.push({ left: rowLeft, right: rowRight })
    if (top < 0) top = y
    bottom = y
    left = Math.min(left, rowLeft)
    right = Math.max(right, rowRight)
  }

  if (top < 0) return null
  return { rows, top, bottom, left, right }
}

/** Row band of a silhouette as a fraction of its own height (0 = top). */
function bandOf(silhouette: Silhouette, from: number, to: number): { left: number; right: number } | null {
  const height = silhouette.bottom - silhouette.top + 1
  const start = silhouette.top + Math.round(height * from)
  const end = silhouette.top + Math.round(height * to)
  let left = Infinity
  let right = -Infinity
  for (let y = start; y <= end; y += 1) {
    const row = silhouette.rows[y]
    if (!row) continue
    left = Math.min(left, row.left)
    right = Math.max(right, row.right)
  }
  if (!Number.isFinite(left)) return null
  return { left, right }
}

/**
 * Places a skeleton over a drawing by reading its shape.
 *
 * The head is the narrow band near the top, the shoulders are the widest band
 * just below it, and the feet sit on the bottom edge. This is a guess, never a
 * verdict: she can drag every dot afterwards, and a wrong guess costs nothing.
 *
 * Returns `null` when the drawing has no readable shape at all (blank, or a
 * single dot), so the caller can keep `DEFAULT_RIG` instead of a broken rig.
 */
export function fitRig(mask: Mask): Rig | null {
  const silhouette = measureSilhouette(mask)
  if (!silhouette) return null

  const boxWidth = silhouette.right - silhouette.left + 1
  const boxHeight = silhouette.bottom - silhouette.top + 1
  if (boxWidth < 8 || boxHeight < 16) return null
  // A body is taller than it is wide. A cape, a crown or a puddle is not, and
  // forcing a skeleton onto it would look broken.
  if (boxHeight < boxWidth * 0.55) return null

  const toUnit = (x: number, y: number): Point => ({
    x: (x - silhouette.left) / boxWidth,
    y: (y - silhouette.top) / boxHeight,
  })

  const head = bandOf(silhouette, 0.04, 0.2) ?? bandOf(silhouette, 0, 0.3)
  const shoulders = bandOf(silhouette, 0.22, 0.36)
  const hips = bandOf(silhouette, 0.48, 0.6)
  const knees = bandOf(silhouette, 0.66, 0.78)
  const feet = bandOf(silhouette, 0.9, 1)
  if (!head || !shoulders || !hips) return null

  const centreX = (shoulders.left + shoulders.right) / 2
  const headWidth = bandWidth(head)
  const shoulderWidth = bandWidth(shoulders)
  // A real figure has a narrow head and a much wider chest. A three-stripe
  // doodle has the same width all the way down, so it gets no skeleton.
  if (headWidth > shoulderWidth * 0.8) return null
  if (shoulderWidth < boxWidth * 0.25) return null

  const shoulderSpan = Math.max(bandWidth(shoulders), boxWidth * 0.28)
  const kneeSpan = knees ? Math.max(bandWidth(knees), boxWidth * 0.16) : boxWidth * 0.16
  const footSpan = feet ? Math.max(bandWidth(feet), boxWidth * 0.2) : boxWidth * 0.2

  const headY = silhouette.top + boxHeight * 0.12
  const neckY = silhouette.top + boxHeight * 0.24
  const chestY = silhouette.top + boxHeight * 0.33
  const hipsY = silhouette.top + boxHeight * 0.55
  const kneeY = silhouette.top + boxHeight * 0.73
  const footY = silhouette.top + boxHeight * 0.97

  const rig = {
    head: toUnit(centreX, headY),
    neck: toUnit(centreX, neckY),
    chest: toUnit(centreX, chestY),
    hips: toUnit(centreX, hipsY),
    shoulderL: toUnit(centreX - shoulderSpan / 2, chestY),
    shoulderR: toUnit(centreX + shoulderSpan / 2, chestY),
    elbowL: toUnit(centreX - shoulderSpan * 0.62, chestY + (hipsY - chestY) * 0.75),
    elbowR: toUnit(centreX + shoulderSpan * 0.62, chestY + (hipsY - chestY) * 0.75),
    handL: toUnit(centreX - shoulderSpan * 0.7, hipsY + (kneeY - hipsY) * 0.15),
    handR: toUnit(centreX + shoulderSpan * 0.7, hipsY + (kneeY - hipsY) * 0.15),
    kneeL: toUnit(centreX - kneeSpan / 2, kneeY),
    kneeR: toUnit(centreX + kneeSpan / 2, kneeY),
    footL: toUnit(centreX - footSpan / 2, footY),
    footR: toUnit(centreX + footSpan / 2, footY),
  } satisfies Rig

  // Clamp into unit space: a sticker can have ink right on its edge.
  const clamp = (value: number) => Math.min(0.98, Math.max(0.02, value))
  for (const name of JOINTS) {
    rig[name] = { x: clamp(rig[name].x), y: clamp(rig[name].y) }
  }
  return readRig(rig)
}

function bandWidth(band: { left: number; right: number }): number {
  return band.right - band.left
}

function rotateAbout(point: Point, pivot: Point, angle: number): Point {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const x = point.x - pivot.x
  const y = point.y - pivot.y
  return { x: pivot.x + x * cos - y * sin, y: pivot.y + x * sin + y * cos }
}

function rotateSubtree(joints: Rig, root: Joint, pivot: Point, angle: number): void {
  const stack: Joint[] = [root]
  while (stack.length > 0) {
    const joint = stack.pop() as Joint
    joints[joint] = rotateAbout(joints[joint], pivot, angle)
    for (const child of CHILDREN[joint]) stack.push(child)
  }
}

/**
 * Forward kinematics: apply every bone angle, then squash and drift the whole
 * figure around its hips. Bones are listed parent-first, so a shoulder moves
 * with the spine before the upper arm rotates around it.
 */
export function solveRig(rig: Rig, pose: Pose): Rig {
  const joints: Rig = {} as Rig
  for (const name of JOINTS) joints[name] = { x: rig[name].x, y: rig[name].y }

  for (const bone of BONES) {
    const degrees = pose.angles[bone.name] ?? 0
    if (degrees === 0) continue
    rotateSubtree(joints, bone.to, joints[bone.from], (degrees * Math.PI) / 180)
  }

  const hips = joints.hips
  for (const name of JOINTS) {
    const point = joints[name]
    joints[name] = {
      x: hips.x + (point.x - hips.x) * pose.flip + pose.dx,
      y: hips.y + (point.y - hips.y) * pose.squash + pose.dy,
    }
  }
  return joints
}

export type Vec = {
  x: number
  y: number
}

export type SkinMesh = {
  /** Rest positions in unit space, one per vertex. */
  rest: Vec[]
  /** The two bones each vertex follows, with weights that sum to 1. */
  weights: { bone: Bone; weight: number }[][]
  triangles: [number, number, number][]
}

function distanceToSegment(point: Vec, from: Vec, to: Vec): number {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = dx * dx + dy * dy
  const t =
    length === 0
      ? 0
      : Math.min(1, Math.max(0, ((point.x - from.x) * dx + (point.y - from.y) * dy) / length))
  return Math.hypot(point.x - (from.x + dx * t), point.y - (from.y + dy * t))
}

/**
 * A grid of quads over the drawing, each vertex tied to the two nearest bones.
 * The triangles are stretched by the posed bones, so one flat drawing bends
 * around its skeleton without being cut into parts first.
 */
export function buildMesh(rig: Rig, columns = 9, rows = 11): SkinMesh {
  const rest: Vec[] = []
  const weights: { bone: Bone; weight: number }[][] = []
  const triangles: [number, number, number][] = []

  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      const point = { x: column / columns, y: row / rows }
      rest.push(point)

      const ranked = BONES.map((bone) => ({
        bone: bone.name,
        distance: distanceToSegment(point, rig[bone.from], rig[bone.to]),
      }))
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 2)

      const falloff = ranked.map((entry) => 1 / (entry.distance * entry.distance + 0.0025))
      const total = falloff[0] + falloff[1]
      weights.push([
        { bone: ranked[0].bone, weight: falloff[0] / total },
        { bone: ranked[1].bone, weight: falloff[1] / total },
      ])
    }
  }

  const stride = columns + 1
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const top = row * stride + column
      const below = top + stride
      triangles.push([top, top + 1, below + 1], [top, below + 1, below])
    }
  }

  return { rest, weights, triangles }
}

type BoneTransform = {
  cos: number
  sin: number
  from: Vec
  posed: Vec
}

/**
 * Linear blend skinning: each bone gets the rigid move that takes its rest
 * segment onto its posed segment, and every vertex follows its two bones.
 */
export function skinMesh(mesh: SkinMesh, rest: Rig, posed: Rig): Vec[] {
  const transforms = new Map<Bone, BoneTransform>()
  for (const bone of BONES) {
    const from = rest[bone.from]
    const to = rest[bone.to]
    const posedFrom = posed[bone.from]
    const posedTo = posed[bone.to]
    const angle =
      Math.atan2(posedTo.y - posedFrom.y, posedTo.x - posedFrom.x) -
      Math.atan2(to.y - from.y, to.x - from.x)
    transforms.set(bone.name, {
      cos: Math.cos(angle),
      sin: Math.sin(angle),
      from,
      posed: posedFrom,
    })
  }

  return mesh.rest.map((point, index) => {
    let x = 0
    let y = 0
    for (const { bone, weight } of mesh.weights[index]) {
      const transform = transforms.get(bone)
      if (!transform) continue
      const dx = point.x - transform.from.x
      const dy = point.y - transform.from.y
      x += (transform.posed.x + dx * transform.cos - dy * transform.sin) * weight
      y += (transform.posed.y + dx * transform.sin + dy * transform.cos) * weight
    }
    return { x, y }
  })
}
