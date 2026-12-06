/**
 * The commands the animation studio understands.
 *
 * Every motion is a small formula rather than a hand-drawn keyframe sheet, so
 * it loops forever, works on any character and costs nothing to store. Time is
 * in seconds; the pose that comes back is fed straight into `solveRig`.
 *
 * Motions come in two kinds:
 *
 * - `whole` motions move the drawing as one piece. They need no skeleton, so
 *   they work on a crown, a cape, a tree or a cat — nothing is ever stuck.
 * - `bones` motions bend the skeleton, for drawings that look like a figure.
 *
 * A drawing only gets a skeleton when she asks for one; until then the studio
 * only offers the whole-image motions, so nothing breaks.
 */

import type { Pose } from './rig'

export type MotionName =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'dance'
  | 'wave'
  | 'spin'
  | 'bob'
  | 'float'
  | 'sway'
  | 'shiver'
  | 'pop'
  | 'grow'

/** Whole-image motions run on anything; bone motions need a fitted skeleton. */
export type MotionKind = 'whole' | 'bones'

export type Motion = {
  name: MotionName
  label: string
  /** One loop of the motion, in seconds. */
  seconds: number
  hint: string
  kind: MotionKind
}

export const MOTIONS: Motion[] = [
  { name: 'bob', label: 'Bob', seconds: 2.2, hint: 'boings up and down', kind: 'whole' },
  { name: 'float', label: 'Float', seconds: 3.4, hint: 'drifts like a balloon', kind: 'whole' },
  { name: 'sway', label: 'Sway', seconds: 2.8, hint: 'leans side to side', kind: 'whole' },
  { name: 'spin', label: 'Spin', seconds: 1.6, hint: 'a full turn', kind: 'whole' },
  { name: 'shiver', label: 'Shiver', seconds: 0.5, hint: 'brrr, a quick shake', kind: 'whole' },
  { name: 'pop', label: 'Pop', seconds: 1.5, hint: 'pops in, then settles', kind: 'whole' },
  { name: 'grow', label: 'Grow', seconds: 2.4, hint: 'gets bigger and smaller', kind: 'whole' },
  { name: 'idle', label: 'Idle', seconds: 2.6, hint: 'breathes on the spot', kind: 'bones' },
  { name: 'walk', label: 'Walk', seconds: 1.1, hint: 'a steady stride', kind: 'bones' },
  { name: 'run', label: 'Run', seconds: 0.68, hint: 'faster and bouncier', kind: 'bones' },
  { name: 'jump', label: 'Jump', seconds: 1.4, hint: 'crouch, leap, land', kind: 'bones' },
  { name: 'dance', label: 'Dance', seconds: 1.5, hint: 'arms up, hips swaying', kind: 'bones' },
  { name: 'wave', label: 'Wave', seconds: 2, hint: 'one hand says hello', kind: 'bones' },
]

/** The motions the studio can offer for a drawing: whole first, always. */
export function motionsFor(hasBones: boolean): Motion[] {
  return MOTIONS.filter((motion) => motion.kind === 'whole' || hasBones)
}

export function motionByName(name: MotionName): Motion {
  return MOTIONS.find((motion) => motion.name === name) ?? MOTIONS[0]
}

/** Where a looping motion is in its cycle, 0 to 1. */
export function phase(seconds: number, cycle: number): number {
  const safe = Number.isFinite(seconds) ? seconds : 0
  const wrap = ((safe % cycle) + cycle) % cycle
  return wrap / cycle
}

const TAU = Math.PI * 2

function swing(p: number, amplitude: number, offset = 0): number {
  return Math.sin((p + offset) * TAU) * amplitude
}

export function poseAt(name: MotionName, seconds: number): Pose {
  const motion = motionByName(name)
  const p = phase(seconds, motion.seconds)

  if (name === 'bob') {
    // A hop: up quickly, a soft landing, a small squash on the way down.
    const hop = Math.sin(p * TAU)
    return {
      angles: {},
      dx: 0,
      dy: -Math.abs(hop) * 0.05,
      squash: 1 - Math.max(0, -hop) * 0.035,
      flip: 1,
    }
  }

  if (name === 'float') {
    const drift = Math.sin(p * TAU)
    return {
      angles: {},
      dx: drift * 0.02,
      dy: Math.sin(p * TAU + Math.PI / 2) * 0.03,
      squash: 1 + drift * 0.015,
      flip: 1,
    }
  }

  if (name === 'sway') {
    // Leaning plus a little slide, so it reads as weight moving, not sliding.
    const lean = Math.sin(p * TAU)
    return {
      angles: {},
      dx: lean * 0.035,
      dy: -Math.abs(lean) * 0.012,
      squash: 1 + Math.abs(lean) * 0.02,
      flip: 1,
    }
  }

  if (name === 'shiver') {
    // Two quick shakes per loop, alternating which way it leans.
    const shake = Math.sin(p * TAU * 3)
    return {
      angles: {},
      dx: shake * 0.006,
      dy: 0,
      squash: 1,
      flip: shake < 0 ? 0.98 : 1,
    }
  }

  if (name === 'pop') {
    // Overshoot out of nothing, then a wobble back to normal size.
    const scale =
      p < 0.45
        ? 0.35 + 0.85 * Math.sin((p / 0.45) * (Math.PI / 2))
        : 1 + Math.sin(((p - 0.45) / 0.55) * TAU) * 0.04
    return { angles: {}, dx: 0, dy: 0, squash: scale, flip: scale }
  }

  if (name === 'grow') {
    const breath = (Math.sin(p * TAU) + 1) / 2 // 0..1, starts small
    const scale = 0.82 + breath * 0.32
    return { angles: {}, dx: 0, dy: 0, squash: scale, flip: scale }
  }

  if (name === 'spin') {
    const turn = Math.cos(p * TAU)
    return {
      // No bone angles: a spin is the flat drawing turning, so a cape or a
      // crown can spin just as well as a figure.
      angles: {},
      dx: 0,
      dy: -Math.abs(Math.sin(p * TAU)) * 0.01,
      squash: 1,
      // Squashing through zero width is what sells a flat drawing turning round.
      flip: Math.abs(turn) < 0.08 ? (turn < 0 ? -0.08 : 0.08) : turn,
    }
  }

  if (name === 'walk' || name === 'run') {
    const stride = name === 'run' ? 1.7 : 1
    const step = Math.sin(p * TAU)
    const lift = Math.abs(Math.cos(p * TAU))
    const up = -lift * 0.012 * stride
    return {
      angles: {
        spine: swing(p, 3 * stride),
        neck: -swing(p, 2),
        thighL: step * 22 * stride,
        thighR: -step * 22 * stride,
        shinL: Math.max(0, -step) * 26 * stride,
        shinR: Math.max(0, step) * 26 * stride,
        armL: -step * 16 * stride,
        armR: step * 16 * stride,
        forearmL: Math.abs(step) * 10,
        forearmR: -Math.abs(step) * 10,
      },
      dx: 0,
      dy: up,
      squash: 1 - lift * 0.01 * stride,
      flip: 1,
    }
  }

  if (name === 'jump') {
    // Crouch, then leap, then land with a squash.
    const crouch = p < 0.22 ? Math.sin((p / 0.22) * Math.PI) : 0
    const air = p >= 0.22 && p < 0.72 ? Math.sin(((p - 0.22) / 0.5) * Math.PI) : 0
    const land = p >= 0.72 ? Math.sin(((p - 0.72) / 0.28) * Math.PI) : 0
    return {
      angles: {
        thighL: crouch * 18 + air * 26,
        thighR: crouch * 18 + air * 26,
        shinL: -crouch * 30 - air * 34,
        shinR: -crouch * 30 - air * 34,
        armL: crouch * 22 + air * 62,
        armR: -crouch * 22 - air * 62,
        spine: crouch * 6 - air * 3 + land * 5,
        neck: -crouch * 4,
      },
      dx: 0,
      dy: crouch * 0.03 - air * 0.14,
      squash: 1 - crouch * 0.05 + air * 0.06 - land * 0.06,
      flip: 1,
    }
  }

  if (name === 'dance') {
    const beat = Math.sin(p * TAU * 2)
    const sway = Math.sin(p * TAU)
    return {
      angles: {
        armL: 62 + beat * 34,
        armR: -62 + beat * 34,
        forearmL: beat * 16,
        forearmR: -beat * 16,
        thighL: beat * 8,
        thighR: -beat * 8,
        shinL: Math.max(0, beat) * 12,
        shinR: Math.max(0, -beat) * 12,
        spine: sway * 7,
        neck: -sway * 5,
        head: beat * 6,
      },
      dx: sway * 0.02,
      dy: -Math.abs(beat) * 0.012,
      squash: 1 + Math.abs(beat) * 0.03,
      flip: 1,
    }
  }

  if (name === 'wave') {
    const wiggle = Math.sin(p * TAU * 2)
    return {
      angles: {
        // Right arm up (negative raises it), forearm fanning side to side.
        armR: -96,
        forearmR: -28 + wiggle * 26,
        armL: 6 + wiggle * 3,
        spine: -3 + wiggle * 1.5,
        neck: 3,
        head: wiggle * 4,
        thighL: 3,
        thighR: -3,
      },
      dx: wiggle * 0.004,
      dy: -Math.abs(wiggle) * 0.004,
      squash: 1,
      flip: 1,
    }
  }

  // idle
  const breath = Math.sin(p * TAU)
  return {
    angles: {
      spine: breath * 1.6,
      neck: -breath * 1.3,
      head: breath * 1.8,
      armL: 5 + breath * 2.5,
      armR: -5 - breath * 2.5,
    },
    dx: 0,
    dy: breath * 0.004,
    squash: 1 + breath * 0.012,
    flip: 1,
  }
}
