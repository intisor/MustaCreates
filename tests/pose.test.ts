import { describe, expect, it } from 'vitest'
import { POSE_KEYPOINTS, keypointsToRig, readPeaks, type Heatmaps, type Peak } from '../src/lib/pose'

const WIDTH = 48
const HEIGHT = 64
const COUNT = 17

/** A heat map with one bright spot per keypoint, placed where we ask. */
function heatmaps(points: { x: number; y: number; score?: number }[]): Heatmaps {
  const data = new Float32Array(COUNT * WIDTH * HEIGHT)
  points.forEach((point, map) => {
    const x = Math.min(WIDTH - 1, Math.max(0, Math.round(point.x * WIDTH - 0.5)))
    const y = Math.min(HEIGHT - 1, Math.max(0, Math.round(point.y * HEIGHT - 0.5)))
    data[map * WIDTH * HEIGHT + y * WIDTH + x] = point.score ?? 0.9
  })
  return { data, count: COUNT, width: WIDTH, height: HEIGHT }
}

/** COCO order: nose, eyes, ears, shoulders, elbows, wrists, hips, knees, ankles. */
function body(score = 0.9): Peak[] {
  const at = (x: number, y: number, value = score) => ({ x, y, score: value })
  return [
    at(0.5, 0.12), // nose
    at(0.47, 0.1),
    at(0.53, 0.1),
    at(0.43, 0.12),
    at(0.57, 0.12),
    at(0.42, 0.32), // left shoulder
    at(0.58, 0.32), // right shoulder
    at(0.36, 0.46), // left elbow
    at(0.64, 0.46), // right elbow
    at(0.32, 0.58), // left wrist
    at(0.68, 0.58), // right wrist
    at(0.46, 0.56), // left hip
    at(0.54, 0.56), // right hip
    at(0.45, 0.76), // left knee
    at(0.55, 0.76), // right knee
    at(0.44, 0.94), // left ankle
    at(0.56, 0.94), // right ankle
  ]
}

function peaksOf(points: Peak[]): Peak[] {
  return readPeaks(heatmaps(points))
}

describe('readPeaks', () => {
  it('finds one bright spot per map, in unit space', () => {
    const peaks = peaksOf(body())
    expect(peaks).toHaveLength(POSE_KEYPOINTS.length)
    expect(peaks[0].x).toBeCloseTo(0.5, 1)
    expect(peaks[0].y).toBeCloseTo(0.12, 1)
    expect(peaks[15].y).toBeCloseTo(0.94, 1)
    expect(peaks[0].score).toBeCloseTo(0.9, 3)
  })

  it('keeps a flat map quiet instead of inventing a joint', () => {
    const flat: Heatmaps = {
      data: new Float32Array(COUNT * WIDTH * HEIGHT),
      count: COUNT,
      width: WIDTH,
      height: HEIGHT,
    }
    const peaks = readPeaks(flat)
    expect(peaks.every((peak) => peak.score === 0)).toBe(true)
    expect(keypointsToRig(peaks)).toBeNull()
  })
})

describe('keypointsToRig', () => {
  it('puts the head, neck and hips where the model found them', () => {
    const rig = keypointsToRig(peaksOf(body()))
    expect(rig).not.toBeNull()
    if (!rig) return
    expect(rig.head.y).toBeLessThan(rig.neck.y)
    expect(rig.neck.y).toBeLessThan(rig.hips.y)
    expect(rig.hips.y).toBeLessThan(rig.footL.y)
    // The neck is the middle of the shoulders, the hips the middle of the hips.
    expect(rig.neck.x).toBeCloseTo(0.5, 1)
    expect(rig.hips.x).toBeCloseTo(0.5, 1)
    // The hands are on the wrists.
    expect(rig.handL.x).toBeLessThan(rig.elbowL.x)
    expect(rig.elbowL.x).toBeLessThan(rig.shoulderL.x)
  })

  it('places an elbow halfway when the model is unsure about it', () => {
    const peaks = peaksOf(body())
    peaks[7] = { ...peaks[7], score: 0.01 }
    const rig = keypointsToRig(peaks)
    expect(rig).not.toBeNull()
    if (!rig) return
    const midX = (rig.shoulderL.x + rig.handL.x) / 2
    expect(rig.elbowL.x).toBeCloseTo(midX, 2)
  })

  it('refuses a drawing with no body', () => {
    const peaks = peaksOf(body())
    // No shoulders and no hips: this is a tree, a cake or a scribble.
    for (const index of [5, 6, 11, 12]) peaks[index] = { ...peaks[index], score: 0 }
    expect(keypointsToRig(peaks)).toBeNull()
  })

  it('follows a figure that is not standing up straight', () => {
    const peaks = peaksOf(body())
    // Arms in the air: both wrists are above the shoulders.
    peaks[9] = { x: 0.3, y: 0.14, score: 0.9 }
    peaks[7] = { x: 0.34, y: 0.22, score: 0.9 }
    const rig = keypointsToRig(peaks)
    expect(rig).not.toBeNull()
    if (!rig) return
    // The rig follows the drawing instead of hanging the arm by the side.
    expect(rig.handL.y).toBeLessThan(rig.shoulderL.y)
    expect(rig.elbowL.y).toBeLessThan(rig.shoulderL.y)
  })

  it('fits a figure lying across the page, head below the hips', () => {
    const peaks = peaksOf(body())
    // Turn the whole figure upside down: this is still a body.
    for (const peak of peaks) peak.y = 1 - peak.y
    const rig = keypointsToRig(peaks)
    expect(rig).not.toBeNull()
    if (!rig) return
    // The dots stay where the AI found them, not on a rigid standing template.
    expect(rig.head.y).toBeCloseTo(0.88, 1)
    expect(rig.hips.y).toBeLessThan(rig.head.y)
  })

  it('mirrors a shoulder the AI did not find instead of refusing the body', () => {
    const peaks = peaksOf(body())
    peaks[6] = { ...peaks[6], score: 0 }
    const rig = keypointsToRig(peaks)
    expect(rig).not.toBeNull()
    if (!rig) return
    // The hidden shoulder lands on the other side of the body, at the same height.
    expect(rig.shoulderR.x).toBeGreaterThan(rig.shoulderL.x)
    expect(rig.shoulderR.y).toBeCloseTo(rig.shoulderL.y, 1)
    expect(rig.neck.x).toBeCloseTo((rig.shoulderL.x + rig.shoulderR.x) / 2, 2)
  })

  it('carries a missing hand on past the elbow', () => {
    const peaks = peaksOf(body())
    peaks[9] = { ...peaks[9], score: 0 }
    const rig = keypointsToRig(peaks)
    expect(rig).not.toBeNull()
    if (!rig) return
    // Down and further out than the elbow: the arm keeps the direction it had.
    expect(rig.handL.y).toBeGreaterThan(rig.elbowL.y)
    expect(rig.handL.x).toBeLessThan(rig.elbowL.x)
  })

  it('keeps every dot inside the sticker', () => {
    const peaks = peaksOf(body())
    peaks[5] = { x: 0.001, y: 0.32, score: 0.9 }
    peaks[15] = { x: 0.44, y: 1, score: 0.9 }
    const rig = keypointsToRig(peaks)
    expect(rig).not.toBeNull()
    if (!rig) return
    for (const point of Object.values(rig)) {
      expect(point.x).toBeGreaterThanOrEqual(0.02)
      expect(point.x).toBeLessThanOrEqual(0.98)
      expect(point.y).toBeGreaterThanOrEqual(0.02)
      expect(point.y).toBeLessThanOrEqual(0.98)
    }
  })
})
