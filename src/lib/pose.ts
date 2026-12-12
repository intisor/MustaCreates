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

/**
 * Places the 14 rig dots on the keypoints the AI is sure about.
 *
 * A missing keypoint is not fatal: an elbow can sit halfway between a shoulder
 * and a wrist, and a knee halfway between a hip and an ankle. What *is* fatal is
 * not knowing where the body is — no shoulders and no hips means this was a tree,
 * not a person — so that returns `null` and the caller keeps the shape guess.
 *
 * The feet are placed on the ankles, not under them: a drawing's shoes are the
 * bottom of the picture, and a rim of paper is part of the sticker.
 */
export function keypointsToRig(peaks: Peak[]): Rig | null {
  if (peaks.length < 17) return null
  const sure = (name: PoseKeypoint): Peak | null => {
    const peak = peaks[POSE_KEYPOINTS.indexOf(name)]
    return peak && peak.score >= MIN_SCORE ? peak : null
  }
  const first = (...names: PoseKeypoint[]): Peak | null => {
    for (const name of names) {
      const peak = sure(name)
      if (peak) return peak
    }
    return null
  }

  const shoulderL = sure('leftShoulder')
  const shoulderR = sure('rightShoulder')
  const hipL = sure('leftHip')
  const hipR = sure('rightHip')
  const head = first('nose', 'leftEye', 'rightEye', 'leftEar', 'rightEar')
  if (!head || !shoulderL || !shoulderR || !hipL || !hipR) return null

  const neck = mid(shoulderL, shoulderR)
  const hips = mid(hipL, hipR)

  // A body stands up: the head is above the neck and the hips below the shoulders.
  // A drawing that fails this was read sideways, so the shape guess is better.
  if (neck.y - head.y < 0.02) return null
  if (hips.y - neck.y < 0.04) return null

  const chest = between(neck, hips, 0.25)

  const arm = (
    shoulder: Peak,
    elbowName: PoseKeypoint,
    wristName: PoseKeypoint,
    side: number,
  ): { elbow: Point; hand: Point } => {
    const wrist = sure(wristName)
    const elbow = sure(elbowName)
    if (wrist) {
      return {
        elbow: elbow ?? between(shoulder, wrist, 0.5),
        hand: wrist,
      }
    }
    // No hand in the drawing? Hang the arm by the side rather than at the shoulder.
    const hand = { x: shoulder.x + side * 0.06, y: chest.y + (hips.y - chest.y) * 0.9 }
    return { elbow: elbow ?? mid(shoulder, hand), hand }
  }

  const leg = (
    hip: Peak,
    kneeName: PoseKeypoint,
    ankleName: PoseKeypoint,
    side: number,
  ): { knee: Point; foot: Point } => {
    const ankle = sure(ankleName)
    const knee = sure(kneeName)
    if (ankle) {
      return { knee: knee ?? between(hip, ankle, 0.5), foot: ankle }
    }
    const foot = { x: hip.x + side * 0.02, y: Math.min(0.98, hip.y + 0.3) }
    return { knee: knee ?? mid(hip, foot), foot }
  }

  const leftArm = arm(shoulderL, 'leftElbow', 'leftWrist', -1)
  const rightArm = arm(shoulderR, 'rightElbow', 'rightWrist', 1)
  const leftLeg = leg(hipL, 'leftKnee', 'leftAnkle', -1)
  const rightLeg = leg(hipR, 'rightKnee', 'rightAnkle', 1)

  const rig: Rig = {
    hips,
    chest,
    neck,
    head,
    shoulderL: { x: shoulderL.x, y: shoulderL.y },
    elbowL: leftArm.elbow,
    handL: leftArm.hand,
    shoulderR: { x: shoulderR.x, y: shoulderR.y },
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
