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
  const crown = bandOf(silhouette, 0.02, 0.08) ?? head
  const shoulders = bandOf(silhouette, 0.22, 0.36)
  const hips = bandOf(silhouette, 0.48, 0.6)
  const knees = bandOf(silhouette, 0.66, 0.78)
  const feet = bandOf(silhouette, 0.9, 1)
  if (!head || !crown || !shoulders || !hips) return null

  const centreX = (shoulders.left + shoulders.right) / 2
  const headWidth = bandWidth(crown)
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

  const shoulderLX = centreX - shoulderSpan / 2
  const shoulderRX = centreX + shoulderSpan / 2
  const hipLX = centreX - kneeSpan / 2
  const hipRX = centreX + kneeSpan / 2

  // Trace actual limb tips in each quadrant so raised arms or wide stances bend naturally.
  const armTipL = extremityInBox(
    mask,
    silhouette.left,
    centreX - shoulderSpan * 0.2,
    silhouette.top + boxHeight * 0.12,
    hipsY,
    shoulderLX,
    chestY,
    shoulderSpan * 0.25,
  )
  const armTipR = extremityInBox(
    mask,
    centreX + shoulderSpan * 0.2,
    silhouette.right,
    silhouette.top + boxHeight * 0.12,
    hipsY,
    shoulderRX,
    chestY,
    shoulderSpan * 0.25,
  )
  const legTipL = extremityInBox(
    mask,
    silhouette.left,
    centreX - 1,
    hipsY + boxHeight * 0.15,
    silhouette.bottom,
    hipLX,
    hipsY,
    boxHeight * 0.18,
  )
  const legTipR = extremityInBox(
    mask,
    centreX + 1,
    silhouette.right,
    hipsY + boxHeight * 0.15,
    silhouette.bottom,
    hipRX,
    hipsY,
    boxHeight * 0.18,
  )

  const handLPx = armTipL ?? { x: centreX - shoulderSpan * 0.7, y: hipsY + (kneeY - hipsY) * 0.15 }
  const handRPx = armTipR ?? { x: centreX + shoulderSpan * 0.7, y: hipsY + (kneeY - hipsY) * 0.15 }
  const footLPx = legTipL ?? { x: centreX - footSpan / 2, y: footY }
  const footRPx = legTipR ?? { x: centreX + footSpan / 2, y: footY }

  const rig = {
    head: toUnit(centreX, headY),
    neck: toUnit(centreX, neckY),
    chest: toUnit(centreX, chestY),
    hips: toUnit(centreX, hipsY),
    shoulderL: toUnit(shoulderLX, chestY),
    shoulderR: toUnit(shoulderRX, chestY),
    elbowL: toUnit((shoulderLX + handLPx.x) / 2, (chestY + handLPx.y) / 2),
    elbowR: toUnit((shoulderRX + handRPx.x) / 2, (chestY + handRPx.y) / 2),
    handL: toUnit(handLPx.x, handLPx.y),
    handR: toUnit(handRPx.x, handRPx.y),
    kneeL: toUnit((centreX - kneeSpan / 2 + footLPx.x) / 2, (hipsY + footLPx.y) / 2),
    kneeR: toUnit((centreX + kneeSpan / 2 + footRPx.x) / 2, (hipsY + footRPx.y) / 2),
    footL: toUnit(footLPx.x, footLPx.y),
    footR: toUnit(footRPx.x, footRPx.y),
  } satisfies Rig

  // Clamp into unit space: a sticker can have ink right on its edge.
  const clamp = (value: number) => Math.min(0.98, Math.max(0.02, value))
  for (const name of JOINTS) {
    rig[name] = { x: clamp(rig[name].x), y: clamp(rig[name].y) }
  }
  return readRig(rig)
}

function extremityInBox(
  mask: Mask,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  originX: number,
  originY: number,
  minDistance: number,
  minAlpha = 24,
): Point | null {
  const startX = Math.max(0, Math.floor(xMin))
  const endX = Math.min(mask.width - 1, Math.ceil(xMax))
  const startY = Math.max(0, Math.floor(yMin))
  const endY = Math.min(mask.height - 1, Math.ceil(yMax))
  if (endX < startX || endY < startY) return null

  let bestX = -1
  let bestY = -1
  let bestDist2 = minDistance * minDistance
  for (let y = startY; y <= endY; y += 1) {
    for (let x = startX; x <= endX; x += 1) {
      if (mask.data[(y * mask.width + x) * 4 + 3] <= minAlpha) continue
      const dx = x - originX
      const dy = y - originY
      const d2 = dx * dx + dy * dy
      if (d2 > bestDist2) {
        bestDist2 = d2
        bestX = x
        bestY = y
      }
    }
  }
  return bestX >= 0 ? { x: bestX, y: bestY } : null
}

export type PoseKeypoint = {
  x: number
  y: number
  score?: number
}

/**
 * Decodes `[1, numJoints, mapH, mapW]` TopDownHeatmap output (used by Meta's
 * Animated Drawings MMPose HRNet model) into normalized `0..1` keypoints.
 */
export function decodePoseHeatmaps(
  data: ArrayLike<number>,
  numJoints: number,
  mapH: number,
  mapW: number,
): PoseKeypoint[] {
  const keypoints: PoseKeypoint[] = []
  const plane = mapH * mapW
  for (let j = 0; j < numJoints; j += 1) {
    const offset = j * plane
    let bestIdx = 0
    let bestVal = -Infinity
    for (let i = 0; i < plane; i += 1) {
      const v = data[offset + i]
      if (v > bestVal) {
        bestVal = v
        bestIdx = i
      }
    }
    const y = Math.floor(bestIdx / mapW)
    const x = bestIdx - y * mapW
    keypoints.push({
      x: (x + 0.5) / mapW,
      y: (y + 0.5) / mapH,
      score: bestVal,
    })
  }
  return keypoints
}

/**
 * Maps 17-point COCO / Meta Animated Drawings keypoints (in 0..1 of a padded
 * canvas) into our 14-joint `Rig` in sprite unit space (0..1 of `bounds`).
 */
export function cocoKeypointsToRig(
  keypoints: PoseKeypoint[],
  bounds: { left: number; top: number; right: number; bottom: number },
): Rig | null {
  if (keypoints.length < 17) return null
  const bw = bounds.right - bounds.left
  const bh = bounds.bottom - bounds.top
  if (bw <= 0.01 || bh <= 0.01) return null

  const clamp = (v: number) => Math.min(0.98, Math.max(0.02, v))
  const toSprite = (pt: PoseKeypoint): Point => ({
    x: clamp((pt.x - bounds.left) / bw),
    y: clamp((pt.y - bounds.top) / bh),
  })

  const head = toSprite(keypoints[0])
  const rawS1 = toSprite(keypoints[5])
  const rawS2 = toSprite(keypoints[6])
  const rawE1 = toSprite(keypoints[7])
  const rawE2 = toSprite(keypoints[8])
  const rawH1 = toSprite(keypoints[9])
  const rawH2 = toSprite(keypoints[10])
  const rawHip1 = toSprite(keypoints[11])
  const rawHip2 = toSprite(keypoints[12])
  const rawK1 = toSprite(keypoints[13])
  const rawK2 = toSprite(keypoints[14])
  const rawF1 = toSprite(keypoints[15])
  const rawF2 = toSprite(keypoints[16])

  // Pair viewer-left (L) and viewer-right (R) so facing matches DEFAULT_RIG.
  const flipArms = rawS1.x > rawS2.x
  const shoulderL = flipArms ? rawS2 : rawS1
  const shoulderR = flipArms ? rawS1 : rawS2
  const elbowL = flipArms ? rawE2 : rawE1
  const elbowR = flipArms ? rawE1 : rawE2
  const handL = flipArms ? rawH2 : rawH1
  const handR = flipArms ? rawH1 : rawH2

  const flipLegs = rawHip1.x > rawHip2.x
  const kneeL = flipLegs ? rawK2 : rawK1
  const kneeR = flipLegs ? rawK1 : rawK2
  const footL = flipLegs ? rawF2 : rawF1
  const footR = flipLegs ? rawF1 : rawF2

  const chest: Point = {
    x: (shoulderL.x + shoulderR.x) / 2,
    y: (shoulderL.y + shoulderR.y) / 2,
  }
  const hips: Point = {
    x: (rawHip1.x + rawHip2.x) / 2,
    y: (rawHip1.y + rawHip2.y) / 2,
  }
  const neck: Point = {
    x: chest.x * 0.55 + head.x * 0.45,
    y: chest.y * 0.55 + head.y * 0.45,
  }

  return readRig({
    hips,
    chest,
    neck,
    head,
    shoulderL,
    elbowL,
    handL,
    shoulderR,
    elbowR,
    handR,
    kneeL,
    footL,
    kneeR,
    footR,
  })
}

function bandWidth(band: { left: number; right: number }): number {
  return band.right - band.left
}

function rotateAbout(point: Point, pivot: Point, angle: number, aspect = 1): Point {
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  const x = (point.x - pivot.x) * aspect
  const y = point.y - pivot.y
  return {
    x: pivot.x + (x * cos - y * sin) / aspect,
    y: pivot.y + (x * sin + y * cos),
  }
}

function rotateSubtree(joints: Rig, root: Joint, pivot: Point, angle: number, aspect = 1): void {
  const stack: Joint[] = [root]
  while (stack.length > 0) {
    const joint = stack.pop() as Joint
    joints[joint] = rotateAbout(joints[joint], pivot, angle, aspect)
    for (const child of CHILDREN[joint]) stack.push(child)
  }
}

/**
 * Forward kinematics: apply every bone angle, then squash and drift the whole
 * figure around its hips. Bones are listed parent-first, so a shoulder moves
 * with the spine before the upper arm rotates around it.
 *
 * `aspect = width / height` keeps limb lengths constant in pixel space when
 * the drawing is taller or wider than a square.
 */
export function solveRig(rig: Rig, pose: Pose, aspect = 1): Rig {
  const safeAspect = aspect > 0 && Number.isFinite(aspect) ? aspect : 1
  const joints: Rig = {} as Rig
  for (const name of JOINTS) joints[name] = { x: rig[name].x, y: rig[name].y }

  for (const bone of BONES) {
    const degrees = pose.angles[bone.name] ?? 0
    if (degrees === 0) continue
    rotateSubtree(joints, bone.to, joints[bone.from], (degrees * Math.PI) / 180, safeAspect)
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

function distanceToSegment(point: Vec, from: Vec, to: Vec, aspect = 1): number {
  const px = point.x * aspect
  const fx = from.x * aspect
  const tx = to.x * aspect
  const dx = tx - fx
  const dy = to.y - from.y
  const length = dx * dx + dy * dy
  const t =
    length === 0
      ? 0
      : Math.min(1, Math.max(0, ((px - fx) * dx + (point.y - from.y) * dy) / length))
  return Math.hypot(px - (fx + dx * t), point.y - (from.y + dy * t))
}

const BONE_GROUPS: [Bone, Bone][] = [
  ['spine', 'neck'],
  ['armL', 'forearmL'],
  ['armR', 'forearmR'],
  ['thighL', 'shinL'],
  ['thighR', 'shinR'],
]

const LIMB_BONES = new Set<Bone>([
  'armL',
  'forearmL',
  'armR',
  'forearmR',
  'thighL',
  'shinL',
  'thighR',
  'shinR',
])

/**
 * Keeps only extremity rotations (arms/hands and legs/feet) so the torso and
 * head ink stays crisp and undistorted on children's drawings.
 */
export function limbOnlyPose(pose: Pose): Pose {
  const angles: Partial<Record<Bone, number>> = {}
  for (const [bone, deg] of Object.entries(pose.angles) as [Bone, number][]) {
    if (LIMB_BONES.has(bone)) angles[bone] = deg
  }
  return { ...pose, angles }
}

/**
 * A grid of quads over the drawing, each vertex tied to two bones within the
 * same body/limb group so swinging arms or legs never stretch torso ink.
 */
export function buildMesh(rig: Rig, columns = 9, rows = 11, aspect = 1): SkinMesh {
  const safeAspect = aspect > 0 && Number.isFinite(aspect) ? aspect : 1
  const rest: Vec[] = []
  const weights: { bone: Bone; weight: number }[][] = []
  const triangles: [number, number, number][] = []
  const boneByName = new Map(BONES.map((b) => [b.name, b]))

  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      const point = { x: column / columns, y: row / rows }
      rest.push(point)

      // Pick the single closest group (body, armL, armR, legL, legR) so limbs
      // never blend weights with the torso or opposite limb.
      let bestGroup = BONE_GROUPS[0]
      let bestDist = Infinity
      let bestPair: [{ bone: Bone; distance: number }, { bone: Bone; distance: number }] = [
        { bone: 'spine', distance: 0 },
        { bone: 'neck', distance: 0 },
      ]

      for (const group of BONE_GROUPS) {
        const b0 = boneByName.get(group[0])!
        const b1 = boneByName.get(group[1])!
        const d0 = distanceToSegment(point, rig[b0.from], rig[b0.to], safeAspect)
        const d1 = distanceToSegment(point, rig[b1.from], rig[b1.to], safeAspect)
        const groupMin = Math.min(d0, d1)
        if (groupMin < bestDist) {
          bestDist = groupMin
          bestGroup = group
          bestPair =
            d0 <= d1
              ? [
                  { bone: bestGroup[0], distance: d0 },
                  { bone: bestGroup[1], distance: d1 },
                ]
              : [
                  { bone: bestGroup[1], distance: d1 },
                  { bone: bestGroup[0], distance: d0 },
                ]
        }
      }

      const falloff = bestPair.map((entry) => 1 / (entry.distance * entry.distance + 0.0008))
      const total = falloff[0] + falloff[1]
      weights.push([
        { bone: bestPair[0].bone, weight: falloff[0] / total },
        { bone: bestPair[1].bone, weight: falloff[1] / total },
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
export function skinMesh(mesh: SkinMesh, rest: Rig, posed: Rig, aspect = 1): Vec[] {
  const safeAspect = aspect > 0 && Number.isFinite(aspect) ? aspect : 1
  const transforms = new Map<Bone, BoneTransform>()
  for (const bone of BONES) {
    const from = rest[bone.from]
    const to = rest[bone.to]
    const posedFrom = posed[bone.from]
    const posedTo = posed[bone.to]
    const angle =
      Math.atan2(posedTo.y - posedFrom.y, (posedTo.x - posedFrom.x) * safeAspect) -
      Math.atan2(to.y - from.y, (to.x - from.x) * safeAspect)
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
      const dx = (point.x - transform.from.x) * safeAspect
      const dy = point.y - transform.from.y
      x += (transform.posed.x + (dx * transform.cos - dy * transform.sin) / safeAspect) * weight
      y += (transform.posed.y + dx * transform.sin + dy * transform.cos) * weight
    }
    return { x, y }
  })
}
