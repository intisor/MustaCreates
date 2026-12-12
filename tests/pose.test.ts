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

  it('refuses a body that reads upside down', () => {
    const peaks = peaksOf(body())
    // Head below the hips: the model looked at a photo of someone lying down, or
    // the sticker is upside down. The shape guess is safer than this rig.
    peaks[0] = { x: 0.5, y: 0.9, score: 0.9 }
    expect(keypointsToRig(peaks)).toBeNull()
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
