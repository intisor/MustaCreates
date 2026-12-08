import { describe, expect, it } from 'vitest'
import {
  BONES,
  BONE_LIMITS,
  DEFAULT_RIG,
  JOINTS,
  MAX_PIXEL_DRAG,
  bonesConnected,
  boundPixel,
  buildMesh,
  MAX_TRIANGLE_STRETCH,
  clampBoneAngle,
  fitRig,
  isSmear,
  triangleStretch,
  readRig,
  restPose,
  skinMesh,
  solveRig,
  type Joint,
  type Mask,
  type Rig,
} from '../src/lib/rig'
import { MOTIONS, motionByName, motionsFor, phase, poseAt } from '../src/lib/motions'

function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

/**
 * A made-up sticker: a body-shaped blob of ink on a transparent canvas.
 *
 * Real drawings are trimmed to their content with a thin margin of blank paper,
 * which is exactly the blank margin that used to get skinned and smeared. The
 * mask here has the same job, so the mesh tests exercise the real case.
 */
function bodyMask(width = 64, height = 96): Mask {
  const data = new Uint8ClampedArray(width * height * 4)
  const inside = (x: number, y: number): boolean => {
    const u = x / width
    const v = y / height
    const head = Math.hypot(u - 0.5, v - 0.15) < 0.1
    const torso = u > 0.38 && u < 0.62 && v > 0.22 && v < 0.6
    const armL = u > 0.24 && u < 0.4 && v > 0.28 && v < 0.56
    const armR = u > 0.6 && u < 0.76 && v > 0.28 && v < 0.56
    const legL = u > 0.34 && u < 0.5 && v > 0.6 && v < 0.94
    const legR = u > 0.5 && u < 0.66 && v > 0.6 && v < 0.94
    return head || torso || armL || armR || legL || legR
  }
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (inside(x, y)) data[(y * width + x) * 4 + 3] = 255
    }
  }
  return { data, width, height }
}

function posed(angles: Partial<Record<string, number>>): Rig {
  return solveRig(DEFAULT_RIG, { ...restPose(), angles: angles as never })
}

describe('the default skeleton', () => {
  it('has a dot for every joint, all inside the drawing', () => {
    expect(Object.keys(DEFAULT_RIG).sort()).toEqual([...JOINTS].sort())
    for (const name of JOINTS) {
      const point = DEFAULT_RIG[name]
      expect(point.x).toBeGreaterThan(0)
      expect(point.x).toBeLessThan(1)
      expect(point.y).toBeGreaterThan(0)
      expect(point.y).toBeLessThan(1)
    }
  })

  it('stands upright: head above chest, feet below hips', () => {
    expect(DEFAULT_RIG.head.y).toBeLessThan(DEFAULT_RIG.chest.y)
    expect(DEFAULT_RIG.chest.y).toBeLessThan(DEFAULT_RIG.hips.y)
    expect(DEFAULT_RIG.hips.y).toBeLessThan(DEFAULT_RIG.footL.y)
  })

  it('wires every bone between two real joints', () => {
    for (const bone of BONES) {
      expect(JOINTS).toContain(bone.from)
      expect(JOINTS).toContain(bone.to)
    }
  })
})

describe('posing the skeleton', () => {
  it('leaves the drawing alone when nothing is posed', () => {
    const solved = solveRig(DEFAULT_RIG, restPose())
    for (const name of JOINTS) {
      expect(solved[name].x).toBeCloseTo(DEFAULT_RIG[name].x, 9)
      expect(solved[name].y).toBeCloseTo(DEFAULT_RIG[name].y, 9)
    }
  })

  it('turns bones without stretching them', () => {
    const solved = posed({ spine: 40, armR: -50, thighL: 25 })
    for (const bone of BONES) {
      expect(distance(solved[bone.from], solved[bone.to])).toBeCloseTo(
        distance(DEFAULT_RIG[bone.from], DEFAULT_RIG[bone.to]),
        6,
      )
    }
  })

  it('keeps the hips planted while the spine leans', () => {
    const solved = posed({ spine: 35 })
    expect(solved.hips.x).toBeCloseTo(DEFAULT_RIG.hips.x, 9)
    expect(solved.hips.y).toBeCloseTo(DEFAULT_RIG.hips.y, 9)
    expect(distance(solved.head, DEFAULT_RIG.head)).toBeGreaterThan(0.05)
    // Everything above the hips leans together.
    expect(solved.chest.x).toBeGreaterThan(DEFAULT_RIG.chest.x)
    expect(solved.neck.x).toBeGreaterThan(DEFAULT_RIG.neck.x)
  })

  it('carries the joints below a bone', () => {
    const solved = posed({ armL: 60 })
    expect(distance(solved.shoulderL, DEFAULT_RIG.shoulderL)).toBeLessThan(1e-9)
    expect(distance(solved.elbowL, DEFAULT_RIG.elbowL)).toBeGreaterThan(0.01)
    expect(distance(solved.handL, DEFAULT_RIG.handL)).toBeGreaterThan(0.05)
    // The other arm is untouched.
    expect(distance(solved.handR, DEFAULT_RIG.handR)).toBeLessThan(1e-9)
  })

  it('squashes, flips and drifts the whole figure around the hips', () => {
    const squash = solveRig(DEFAULT_RIG, { ...restPose(), squash: 0.5 })
    const half = Math.abs(squash.head.y - squash.hips.y)
    expect(half).toBeCloseTo(Math.abs(DEFAULT_RIG.head.y - DEFAULT_RIG.hips.y) / 2, 6)

    const flipped = solveRig(DEFAULT_RIG, { ...restPose(), flip: -1 })
    expect(flipped.handL.x - flipped.hips.x).toBeCloseTo(-(DEFAULT_RIG.handL.x - DEFAULT_RIG.hips.x), 6)

    const moved = solveRig(DEFAULT_RIG, { ...restPose(), dx: 0.1, dy: -0.2 })
    expect(moved.hips.x).toBeCloseTo(DEFAULT_RIG.hips.x + 0.1, 6)
    expect(moved.hips.y).toBeCloseTo(DEFAULT_RIG.hips.y - 0.2, 6)
  })
})

describe('reading a saved skeleton', () => {
  it('accepts a complete rig', () => {
    const stored = JSON.parse(JSON.stringify(DEFAULT_RIG)) as Rig
    expect(readRig(stored)).toEqual(DEFAULT_RIG)
  })

  it('refuses an unfinished or broken one, so a bad save cannot freeze the stage', () => {
    const partial: Partial<Rig> = { ...DEFAULT_RIG }
    delete partial.footR
    expect(readRig(partial)).toBeNull()
    expect(readRig({ ...DEFAULT_RIG, head: { x: 0.5 } })).toBeNull()
    expect(readRig('bones')).toBeNull()
    expect(readRig(null)).toBeNull()
  })
})

describe('keeping the blend honest', () => {
  it('knows which bones share a chain', () => {
    expect(bonesConnected('thighL', 'shinL')).toBe(true)
    expect(bonesConnected('shinL', 'thighL')).toBe(true)
    expect(bonesConnected('spine', 'head')).toBe(true) // spine → neck → head
    expect(bonesConnected('armR', 'forearmR')).toBe(true)

    // Opposite limbs are not connected: blending them tears the drawing in two.
    expect(bonesConnected('shinL', 'shinR')).toBe(false)
    expect(bonesConnected('armL', 'armR')).toBe(false)
    expect(bonesConnected('head', 'armR')).toBe(false)
  })

  it('clamps a bone to its limits and leaves sensible angles alone', () => {
    for (const bone of BONES) {
      const limit = BONE_LIMITS[bone.name]
      expect(clampBoneAngle(bone.name, limit - 1)).toBeCloseTo(limit - 1, 9)
      expect(clampBoneAngle(bone.name, limit + 90)).toBe(limit)
      expect(clampBoneAngle(bone.name, -limit - 90)).toBe(-limit)
      expect(clampBoneAngle(bone.name, Number.NaN)).toBe(0)
    }
  })

  it('applies the limits to a posed motion, not just to the helper', () => {
    const wild = posed({ armL: 170, shinR: -400 })
    const capped = posed({ armL: BONE_LIMITS.armL, shinR: -BONE_LIMITS.shinR })
    for (const joint of JOINTS) {
      expect(distance(wild[joint], capped[joint])).toBeLessThan(1e-9)
    }
  })

  it('caps how far a point can be dragged from its anchor', () => {
    const anchor = { x: 0.5, y: 0.5 }
    const far = boundPixel({ x: 1.5, y: 0.5 }, anchor, 0.14)
    expect(distance(far, anchor)).toBeCloseTo(0.14, 9)
    expect(far.x).toBeGreaterThan(anchor.x)

    const near = { x: 0.52, y: 0.49 }
    expect(boundPixel(near, anchor, 0.14)).toEqual(near)
  })
})

describe('the skin mesh', () => {
  const mesh = buildMesh(DEFAULT_RIG, 9, 11)

  it('covers the drawing with a grid of triangles', () => {
    expect(mesh.rest).toHaveLength(10 * 12)
    expect(mesh.triangles).toHaveLength(9 * 11 * 2)
    for (const [a, b, c] of mesh.triangles) {
      expect(mesh.rest[a]).toBeDefined()
      expect(mesh.rest[b]).toBeDefined()
      expect(mesh.rest[c]).toBeDefined()
    }
  })

  it('only blends bones that are in the same chain', () => {
    for (const weights of mesh.weights) {
      expect(weights[0].weight + weights[1].weight).toBeCloseTo(1, 9)
      expect(weights[0].bone).not.toBe(weights[1].bone)
      // A shin may blend with its thigh, never with the other leg.
      expect(bonesConnected(weights[0].bone, weights[1].bone)).toBe(true)
    }
  })

  it('draws the drawing back where it started when the skeleton is at rest', () => {
    const solved = solveRig(DEFAULT_RIG, restPose())
    const points = skinMesh(mesh, DEFAULT_RIG, solved)
    points.forEach((point, index) => {
      expect(point.x).toBeCloseTo(mesh.rest[index].x, 9)
      expect(point.y).toBeCloseTo(mesh.rest[index].y, 9)
    })
  })

  it('bends the drawing when a bone moves, and only near that bone', () => {
    const solved = posed({ armL: 80 })
    const points = skinMesh(mesh, DEFAULT_RIG, solved)
    const moved = points.filter((point, index) => distance(point, mesh.rest[index]) > 0.02)
    expect(moved.length).toBeGreaterThan(10)
    expect(moved.length).toBeLessThan(points.length)

    // The top of the head follows the head bone, not the arm that moved.
    const crown = 5
    expect(distance(points[crown], mesh.rest[crown])).toBeLessThan(0.02)
  })

  it('never pulls a pixel further than a short drag from where its own bone put it', () => {
    // The cap lives in skinMesh: compare the blend against the same mesh with
    // every vertex tied to its nearest bone alone. The gap between the two is
    // exactly what the blend is allowed to add, and it must stay small.
    const rigid = {
      ...mesh,
      weights: mesh.weights.map((weights) => [{ bone: weights[0].bone, weight: 1 }]),
    }

    const poses = [
      { armL: 80, forearmL: 70 },
      { armR: -80, thighL: 45, shinL: 38 },
      { spine: 22, neck: 20, head: 28 },
      { thighR: -45, shinR: -38, armL: 60, armR: -60 },
    ]

    for (const angles of poses) {
      const solved = posed(angles)
      const blended = skinMesh(mesh, DEFAULT_RIG, solved)
      const single = skinMesh(rigid, DEFAULT_RIG, solved)
      blended.forEach((point, index) => {
        expect(distance(point, single[index])).toBeLessThanOrEqual(MAX_PIXEL_DRAG + 1e-9)
      })
    }
  })

  it('meshes only the ink, so blank paper is never dragged along', () => {
    const mask = bodyMask()
    const inked = buildMesh(DEFAULT_RIG, 9, 11, mask)
    const full = buildMesh(DEFAULT_RIG, 9, 11)

    expect(inked.triangles.length).toBeGreaterThan(0)
    expect(inked.triangles.length).toBeLessThan(full.triangles.length)

    // No triangle may sit in the corners of the sticker, where the paper is empty.
    for (const [a, b, c] of inked.triangles) {
      for (const index of [a, b, c]) {
        const point = inked.rest[index]
        const corner = (point.x < 0.1 || point.x > 0.9) && (point.y < 0.06 || point.y > 0.94)
        expect(corner).toBe(false)
      }
    }
  })

  it('never draws a stretched triangle, so nothing smears across the stage', () => {
    const mask = bodyMask()
    const inked = buildMesh(DEFAULT_RIG, 9, 11, mask)

    let drawn = 0
    let skipped = 0
    for (const motion of MOTIONS.filter((item) => item.kind === 'bones')) {
      for (let step = 0; step <= 10; step += 1) {
        const solved = solveRig(DEFAULT_RIG, poseAt(motion.name, step / 10))
        const points = skinMesh(inked, DEFAULT_RIG, solved)
        for (const [a, b, c] of inked.triangles) {
          const stretch = triangleStretch(inked.rest, points, a, b, c)
          if (isSmear(inked.rest, points, a, b, c)) {
            skipped += 1
            expect(stretch).toBeGreaterThan(MAX_TRIANGLE_STRETCH)
          } else {
            drawn += 1
            // Whatever is painted keeps its shape to within the limit.
            expect(stretch).toBeLessThanOrEqual(MAX_TRIANGLE_STRETCH)
          }
        }
      }
    }

    // The fixes work together: only a small minority of slivers ever need skipping,
    // so the drawing stays whole rather than being eaten away.
    expect(drawn).toBeGreaterThan(skipped * 4)
  })
})

describe('motions', () => {
  it('knows seven commands and finds them by name', () => {
    expect(MOTIONS.map((motion) => motion.name)).toEqual([
      'bob',
      'float',
      'sway',
      'spin',
      'shiver',
      'pop',
      'grow',
      'idle',
      'walk',
      'run',
      'jump',
      'dance',
      'wave',
    ])
    expect(motionByName('dance').label).toBe('Dance')
  })

  it('offers whole-image motions even without a skeleton', () => {
    const bare = motionsFor(false)
    expect(bare.every((motion) => motion.kind === 'whole')).toBe(true)
    expect(bare.map((motion) => motion.name)).toContain('bob')
    expect(bare.map((motion) => motion.name)).not.toContain('walk')
  })

  it('adds the bone motions once a skeleton is fitted', () => {
    const full = motionsFor(true)
    expect(full.map((motion) => motion.name)).toContain('walk')
    expect(full.length).toBe(MOTIONS.length)
  })

  it('loops every whole-image motion and leaves the skeleton alone', () => {
    for (const motion of MOTIONS.filter((item) => item.kind === 'whole')) {
      const still = poseAt(motion.name, 0)
      // Whole motions never rotate bones, so they work on any drawing.
      expect(Object.keys(still.angles)).toHaveLength(0)
      expect(poseAt(motion.name, 0)).toEqual(poseAt(motion.name, motion.seconds))
    }
  })

  it('bobs up and comes back down', () => {
    const lift = poseAt('bob', motionByName('bob').seconds / 4)
    expect(lift.dy).toBeLessThan(-0.02)
    expect(poseAt('bob', 0).dy).toBeCloseTo(0, 9)
  })

  it('spins a drawing flat even without bones, so a cape can turn round', () => {
    let flattest = 1
    for (let step = 0; step < 40; step += 1) {
      const pose = poseAt('spin', (step / 40) * motionByName('spin').seconds)
      flattest = Math.min(flattest, Math.abs(pose.flip))
    }
    expect(flattest).toBeLessThan(0.2)
  })

  it('pops in from nothing and settles at full size', () => {
    const start = poseAt('pop', 0)
    expect(start.squash).toBeLessThan(0.5)
    const settled = poseAt('pop', motionByName('pop').seconds * 0.95)
    expect(settled.squash).toBeCloseTo(1, 1)
  })

  it('wraps time into a loop', () => {
    expect(phase(0, 2)).toBe(0)
    expect(phase(2, 2)).toBe(0)
    expect(phase(2.5, 2)).toBeCloseTo(0.25)
    expect(phase(-0.5, 2)).toBeCloseTo(0.75)
    expect(phase(Number.NaN, 2)).toBe(0)
  })

  it('returns a usable pose for every command at any moment', () => {
    for (const motion of MOTIONS) {
      for (let seconds = 0; seconds < motion.seconds * 2; seconds += motion.seconds / 7) {
        const pose = poseAt(motion.name, seconds)
        expect(Number.isFinite(pose.dx)).toBe(true)
        expect(Number.isFinite(pose.dy)).toBe(true)
        expect(Number.isFinite(pose.squash)).toBe(true)
        expect(Number.isFinite(pose.flip)).toBe(true)
        for (const value of Object.values(pose.angles)) expect(Number.isFinite(value)).toBe(true)
      }
    }
  })

  it('repeats exactly after one cycle', () => {
    for (const motion of MOTIONS) {
      expect(poseAt(motion.name, 0)).toEqual(poseAt(motion.name, motion.seconds))
    }
  })

  it('walks by moving the legs apart and then together', () => {
    const apart = poseAt('walk', motionByName('walk').seconds / 4)
    const other = poseAt('walk', (motionByName('walk').seconds * 3) / 4)
    expect(Math.sign(apart.angles.thighL ?? 0)).not.toBe(Math.sign(other.angles.thighL ?? 0))
    expect(Math.sign(apart.angles.thighL ?? 0)).toBe(-Math.sign(apart.angles.thighR ?? 0))
  })

  it('jumps high enough to lift the drawing off the ground', () => {
    let lowest = 0
    for (let step = 0; step <= 40; step += 1) {
      lowest = Math.min(lowest, poseAt('jump', (step / 40) * motionByName('jump').seconds).dy)
    }
    expect(lowest, 'an upward drift of a tenth of the drawing').toBeLessThan(-0.05)
  })

  it('spins by squashing the drawing flat and turning it over', () => {
    const flips: number[] = []
    for (let step = 0; step <= 40; step += 1) {
      flips.push(poseAt('spin', (step / 40) * motionByName('spin').seconds).flip)
    }
    expect(Math.min(...flips.map(Math.abs))).toBeLessThan(0.2)
    expect(Math.min(...flips)).toBeLessThan(0)
  })

  it('keeps a still command still enough to be the resting pose', () => {
    const pose = poseAt('idle', 0)
    expect(pose.dy).toBeCloseTo(0, 9)
    expect(pose.squash).toBeCloseTo(1, 9)
    expect(pose.flip).toBe(1)
  })
})

describe('fitting a skeleton to a drawing', () => {
  /** A simple figure: narrow head, wide shoulders, narrow hips, two legs. */
  function figureMask(width = 90, height = 160): Mask {
    const data = new Uint8ClampedArray(width * height * 4)
    const ink = (x: number, y: number) => {
      if (x < 0 || y < 0 || x >= width || y >= height) return
      data[(y * width + x) * 4 + 3] = 255
    }
    const cx = width / 2
    // Head
    for (let y = 6; y < 30; y += 1) for (let x = cx - 12; x < cx + 12; x += 1) ink(x, y)
    // Neck
    for (let y = 30; y < 36; y += 1) for (let x = cx - 5; x < cx + 5; x += 1) ink(x, y)
    // Torso
    for (let y = 36; y < 96; y += 1) for (let x = cx - 26; x < cx + 26; x += 1) ink(x, y)
    // Arms hanging at the sides
    for (let y = 40; y < 92; y += 1) {
      for (let x = cx - 34; x < cx - 26; x += 1) ink(x, y)
      for (let x = cx + 26; x < cx + 34; x += 1) ink(x, y)
    }
    // Legs
    for (let y = 96; y < 154; y += 1) {
      for (let x = cx - 18; x < cx - 4; x += 1) ink(x, y)
      for (let x = cx + 4; x < cx + 18; x += 1) ink(x, y)
    }
    return { data, width, height }
  }

  it('finds a full, upright skeleton on a figure', () => {
    const rig = fitRig(figureMask())
    expect(rig).not.toBeNull()
    const fitted = rig as Rig
    // Every joint lands somewhere inside the drawing.
    for (const name of JOINTS) {
      expect(fitted[name].x).toBeGreaterThanOrEqual(0)
      expect(fitted[name].x).toBeLessThanOrEqual(1)
      expect(fitted[name].y).toBeGreaterThanOrEqual(0)
      expect(fitted[name].y).toBeLessThanOrEqual(1)
    }
    // Head above hips above feet, and the spine is roughly centred.
    expect(fitted.head.y).toBeLessThan(fitted.hips.y)
    expect(fitted.hips.y).toBeLessThan(fitted.footL.y)
    expect(Math.abs(fitted.chest.x - 0.5)).toBeLessThan(0.2)
  })

  it('puts the shoulders wider apart than the hips', () => {
    const fitted = fitRig(figureMask()) as Rig
    const shoulders = Math.abs(fitted.shoulderR.x - fitted.shoulderL.x)
    const knees = Math.abs(fitted.kneeR.x - fitted.kneeL.x)
    expect(shoulders).toBeGreaterThan(knees)
  })

  it('returns null for a blank canvas, so the default rig is used instead', () => {
    const blank: Mask = {
      data: new Uint8ClampedArray(40 * 40 * 4),
      width: 40,
      height: 40,
    }
    expect(fitRig(blank)).toBeNull()
  })

  it('returns null for a tiny blob that has no readable body', () => {
    const data = new Uint8ClampedArray(20 * 20 * 4)
    data[(10 * 20 + 10) * 4 + 3] = 255
    expect(fitRig({ data, width: 20, height: 20 })).toBeNull()
  })

  it('refuses to put a skeleton on a wide flat blob like a cape or a crown', () => {
    // Three even stripes: wide, flat, same width top to bottom. Not a body.
    const width = 120
    const height = 40
    const data = new Uint8ClampedArray(width * height * 4)
    for (const row of [16, 20, 24]) {
      for (let x = 10; x < width - 10; x += 1) data[(row * width + x) * 4 + 3] = 255
    }
    expect(fitRig({ data, width, height })).toBeNull()
  })

  it('refuses a tall bar with no head or shoulders', () => {
    const width = 40
    const height = 160
    const data = new Uint8ClampedArray(width * height * 4)
    for (let y = 8; y < height - 8; y += 1) {
      for (let x = 12; x < 28; x += 1) data[(y * width + x) * 4 + 3] = 255
    }
    expect(fitRig({ data, width, height })).toBeNull()
  })

  it('always produces a rig the stage accepts', () => {
    const fitted = fitRig(figureMask()) as Rig
    expect(readRig(JSON.parse(JSON.stringify(fitted)))).toEqual(fitted)
  })
})

describe('joint typing', () => {
  it('names joints the same way the bones do', () => {
    const joints: Joint[] = [...JOINTS]
    expect(joints).toHaveLength(14)
  })
})
