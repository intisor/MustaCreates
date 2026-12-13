/**
 * Turning the AI's heatmaps into a skeleton.
 *
 * The model is a 17-keypoint pose model in COCO order. It looks at a drawing and
 * paints 17 small heat maps: one bright spot per keypoint, the brightest pixel
 * being where it thinks that joint is. This file is the plain maths half — find
 * the bright spots, then place the 14 rig dots on them. No canvas, so it runs in
 * Node tests.
 */

import { JOINTS, type Point, type Rig } from './rig'

/** The 17 keypoints, in the order the model returns them (COCO). */
export const POSE_KEYPOINTS = [
  'nose',
  'leftEye',
  'rightEye',
  'leftEar',
  'rightEar',
  'leftShoulder',
  'rightShoulder',
  'leftElbow',
  'rightElbow',
  'leftWrist',
  'rightWrist',
  'leftHip',
  'rightHip',
  'leftKnee',
  'rightKnee',
  'leftAnkle',
  'rightAnkle',
] as const

export type PoseKeypoint = (typeof POSE_KEYPOINTS)[number]

/** One bright spot: where it is in the sticker (0..1) and how sure the AI is. */
export type Peak = Point & { score: number }

export type Heatmaps = {
  data: Float32Array
  /** Number of maps, one per keypoint. */
  count: number
  width: number
  height: number
}

/** A keypoint below this is not ink, just a blur the model guessed at. */
export const MIN_SCORE = 0.2

/**
 * Reads one bright spot from each heat map.
 *
 * The spot is found by the brightest pixel, then nudged by its neighbours: a
 * heat map is smooth, so the true joint sits between pixels. Without this the
 * skeleton would jump a whole cell (2% of the drawing) at a time.
 */
export function readPeaks(heatmaps: Heatmaps): Peak[] {
  const { data, count, width, height } = heatmaps
  const peaks: Peak[] = []
  for (let map = 0; map < count; map += 1) {
    const base = map * width * height
    let best = 0
    let bestIndex = 0
    for (let index = 0; index < width * height; index += 1) {
      const value = data[base + index]
      if (value > best) {
        best = value
        bestIndex = index
      }
    }
    const x = bestIndex % width
    const y = Math.floor(bestIndex / width)
    // Sub-pixel nudge from the left and right neighbours (or zero at an edge).
    const left = x > 0 ? data[base + bestIndex - 1] : best
    const right = x < width - 1 ? data[base + bestIndex + 1] : best
    const up = y > 0 ? data[base + bestIndex - width] : best
    const down = y < height - 1 ? data[base + bestIndex + width] : best
    const across = left + right + 1e-6
    const along = up + down + 1e-6
    const dx = (right - left) / across / 2
    const dy = (down - up) / along / 2
    peaks.push({
      x: Math.min(1, Math.max(0, (x + 0.5 + dx) / width)),
      y: Math.min(1, Math.max(0, (y + 0.5 + dy) / height)),
      score: Math.max(0, Math.min(1, best)),
    })
  }
  return peaks
}

const mid = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })
const between = (a: Point, b: Point, t: number): Point => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
})

const sub = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y })
const along = (from: Point, direction: Point, length: number): Point => ({
  x: from.x + direction.x * length,
  y: from.y + direction.y * length,
})

/** A direction with length 1, or `null` when the two points sit on top of each other. */
function unit(from: Point, to: Point): Point | null {
  const dx = to.x - from.x
  const dy = to.y - from.y
  const length = Math.hypot(dx, dy)
  if (length < 1e-6) return null
  return { x: dx / length, y: dy / length }
}

/**
 * Places the 14 rig dots on the keypoints the AI is sure about.
 *
 * It follows the drawing, it does not force a standing person onto it. A figure
 * with its arms in the air, a person sitting, a figure lying across the page: the
 * rig bends where the AI found the joints. There is no "head must be above the
 * hips" rule.
 *
 * A missing keypoint is not fatal either. An elbow sits halfway between a shoulder
 * and a wrist; a missing hand continues the arm in the direction the AI did find;
 * one shoulder or one hip hidden from view is mirrored across the body's own axis
 * (the line from the head to the hips), so a side view still gets a body.
 *
 * What *is* fatal is not knowing where the body is — no shoulder and no hip means
 * a tree, not a person — so that returns `null` and the caller keeps the shape
 * guess.
 */
export function keypointsToRig(peaks: Peak[]): Rig | null {
  if (peaks.length < 17) return null
  const sure = (name: PoseKeypoint): Peak | null => {
    const peak = peaks[POSE_KEYPOINTS.indexOf(name)]
    return peak && peak.score >= MIN_SCORE ? peak : null
  }

  const shoulderL = sure('leftShoulder')
  const shoulderR = sure('rightShoulder')
  const hipL = sure('leftHip')
  const hipR = sure('rightHip')
  const face = (['nose', 'leftEye', 'rightEye', 'leftEar', 'rightEar'] as const)
    .map(sure)
    .filter((peak): peak is Peak => peak !== null)
  const head =
    face.length > 0
      ? (() => {
          let sumX = 0
          let sumY = 0
          let total = 0
          for (const peak of face) {
            sumX += peak.x * peak.score
            sumY += peak.y * peak.score
            total += peak.score
          }
          return { x: sumX / total, y: sumY / total, score: total / face.length }
        })()
      : null
  if (!head) return null
  if (!shoulderL && !shoulderR) return null
  if (!hipL && !hipR) return null

  // The body's own axis: head to a hip the AI really found. Every guess below is
  // made along this line, so it follows the drawing even when it is tilted.
  const axis = unit(head, (hipL ?? hipR) as Peak)
  if (!axis) return null

  /**
   * A pair of joints where the AI may have found only one half.
   *
   * The missing one is the found one reflected across the body axis, so it lands
   * on the other side at the same height. A body that is nearly edge-on would put
   * the two dots on top of each other, so the mirror keeps a minimum width.
   */
  const pair = (a: Peak | null, b: Peak | null, width: number): [Point, Point] => {
    if (a && b) return [a, b]
    const found = (a ?? b) as Peak
    const offset = sub(found, head)
    const dot = offset.x * axis.x + offset.y * axis.y
    // How far the found joint sits to the side of the body axis.
    const across = { x: offset.x - dot * axis.x, y: offset.y - dot * axis.y }
    const acrossLength = Math.hypot(across.x, across.y)
    const half = width / 2
    let mirror: Point
    if (acrossLength < 1e-6) {
      // Edge-on: there is no side to read, so give the body a small width.
      mirror = along(found, { x: -axis.y, y: axis.x }, width)
    } else {
      const stretch = Math.max(1, half / acrossLength)
      mirror = {
        x: head.x + dot * axis.x - across.x * stretch,
        y: head.y + dot * axis.y - across.y * stretch,
      }
    }
    return a ? [found, mirror] : [mirror, found]
  }

  const [shoulderLeft, shoulderRight] = pair(shoulderL, shoulderR, 0.2)
  const [hipLeft, hipRight] = pair(hipL, hipR, 0.14)
  const neck = mid(shoulderLeft, shoulderRight)
  const hips = mid(hipLeft, hipRight)

  // Head and hips on top of each other is a blot, not a body.
  if (Math.hypot(hips.x - head.x, hips.y - head.y) < 0.08) return null

  // Motions (like `wave`) expect `L` on the viewer's left and `R` on the
  // viewer's right (matching `DEFAULT_RIG`), whereas COCO outputs anatomical
  // left/right. If the shoulders sit on the opposite sides of the body axis,
  // swap L and R so `wave` raises the arm up instead of swinging it down.
  const cross =
    (hips.x - head.x) * (shoulderRight.y - shoulderLeft.y) -
    (hips.y - head.y) * (shoulderRight.x - shoulderLeft.x)
  const flipped = cross > 0
  const sL = flipped ? shoulderRight : shoulderLeft
  const sR = flipped ? shoulderLeft : shoulderRight
  const hL = flipped ? hipRight : hipLeft
  const hR = flipped ? hipLeft : hipRight

  const chest = between(neck, hips, 0.25)

  const arm = (
    shoulder: Point,
    elbowName: PoseKeypoint,
    wristName: PoseKeypoint,
  ): { elbow: Point; hand: Point } => {
    const wrist = sure(wristName)
    const elbow = sure(elbowName)
    if (wrist) return { elbow: elbow ?? between(shoulder, wrist, 0.5), hand: wrist }
    // No hand in the drawing: continue the arm the way the elbow already points.
    const upper = elbow ? unit(shoulder, elbow) : null
    if (upper && elbow) return { elbow, hand: along(elbow, upper, 0.14) }
    return { elbow: along(shoulder, axis, 0.16), hand: along(shoulder, axis, 0.3) }
  }

  const leg = (
    hip: Point,
    kneeName: PoseKeypoint,
    ankleName: PoseKeypoint,
  ): { knee: Point; foot: Point } => {
    const ankle = sure(ankleName)
    const knee = sure(kneeName)
    if (ankle) return { knee: knee ?? between(hip, ankle, 0.5), foot: ankle }
    // No ankle: carry the leg on past the knee at the same length.
    const thigh = knee ? unit(hip, knee) : axis
    const kneeAt = knee ?? along(hip, axis, 0.22)
    if (!thigh) return { knee: kneeAt, foot: along(kneeAt, axis, 0.22) }
    return { knee: kneeAt, foot: along(kneeAt, thigh, 0.22) }
  }

  const leftArm = arm(
    sL,
    flipped ? 'rightElbow' : 'leftElbow',
    flipped ? 'rightWrist' : 'leftWrist',
  )
  const rightArm = arm(
    sR,
    flipped ? 'leftElbow' : 'rightElbow',
    flipped ? 'leftWrist' : 'rightWrist',
  )
  const leftLeg = leg(
    hL,
    flipped ? 'rightKnee' : 'leftKnee',
    flipped ? 'rightAnkle' : 'leftAnkle',
  )
  const rightLeg = leg(
    hR,
    flipped ? 'leftKnee' : 'rightKnee',
    flipped ? 'leftAnkle' : 'rightAnkle',
  )

  const rig: Rig = {
    hips,
    chest,
    neck,
    head,
    shoulderL: sL,
    elbowL: leftArm.elbow,
    handL: leftArm.hand,
    shoulderR: sR,
    elbowR: rightArm.elbow,
    handR: rightArm.hand,
    kneeL: leftLeg.knee,
    footL: leftLeg.foot,
    kneeR: rightLeg.knee,
    footR: rightLeg.foot,
  }

  // A sticker can have ink on its very edge. Keep every dot inside the picture.
  const clamp = (value: number) => Math.min(0.98, Math.max(0.02, value))
  for (const name of JOINTS) {
    rig[name] = { x: clamp(rig[name].x), y: clamp(rig[name].y) }
  }
  return rig
}
