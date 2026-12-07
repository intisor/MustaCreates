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

/**
 * A move she invented: a short run of motions, played one after another.
 *
 * Her fifteen built-in motions are the alphabet; a move is a word she builds from
 * them. "Hopping" is bob, bob, pop. Nothing is recorded, so a move costs a few
 * bytes and paints at full speed on any phone.
 *
 * `steps` hold the *index* into the built-in motions rather than their names. Adding
 * a motion in the middle of `MOTIONS` would otherwise silently change every move she
 * made, and a move whose step no longer exists has to be repairable.
 */
export type MoveStep = { motion: MotionName; beats: number }

export type Move = {
  id: string
  name: string
  /** One after another, like frames in a flip book. Never empty. */
  steps: MoveStep[]
  /** How long each step holds, in milliseconds. */
  beatMs: number
  createdAt: number
  updatedAt: number
}

export const MIN_BEAT_MS = 220
export const MAX_BEAT_MS = 1400
export const DEFAULT_BEAT_MS = 520
/** A move that never ends would leave her actor stuck doing it forever. */
export const MAX_STEPS = 8

export function clampBeat(ms: number): number {
  if (!Number.isFinite(ms)) return DEFAULT_BEAT_MS
  return Math.min(MAX_BEAT_MS, Math.max(MIN_BEAT_MS, Math.round(ms)))
}

/** A brand new move: something obvious that already looks convincing. */
export function newMove(name = '', steps?: MoveStep[]): Move {
  const now = Date.now()
  return {
    id: crypto.randomUUID(),
    name,
    steps: steps && steps.length > 0 ? steps.slice(0, MAX_STEPS) : [{ motion: 'bob', beats: 2 }],
    beatMs: DEFAULT_BEAT_MS,
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * Reading is deliberately forgiving: an old or hand-edited record still becomes a
 * usable move, because a move she cannot open is worse than a plain one.
 */
export function readMove(source: unknown): Move | null {
  if (!source || typeof source !== 'object') return null
  const raw = source as Partial<Move>
  if (typeof raw.id !== 'string') return null
  const steps = Array.isArray(raw.steps)
    ? raw.steps
        .map((step) => {
          if (!step || typeof step !== 'object') return null
          const item = step as Partial<MoveStep>
          const found = MOTIONS.find((motion) => motion.name === item.motion)
          if (!found) return null
          const beats = Number.isFinite(Number(item.beats)) ? Math.round(Number(item.beats)) : 1
          return { motion: found.name, beats: Math.min(4, Math.max(1, beats)) }
        })
        .filter((step): step is MoveStep => step !== null)
        .slice(0, MAX_STEPS)
    : []
  const now = Date.now()
  return {
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name : '',
    steps: steps.length > 0 ? steps : [{ motion: 'bob', beats: 1 }],
    beatMs: clampBeat(Number(raw.beatMs)),
    createdAt: Number(raw.createdAt) || now,
    updatedAt: Number(raw.updatedAt) || now,
  }
}

/** Adds one beat of a motion to the end of a move, or extends the last one. */
export function addStep(move: Move, motion: MotionName): Move {
  const last = move.steps[move.steps.length - 1]
  if (last && last.motion === motion) {
    return { ...move, steps: [...move.steps.slice(0, -1), { ...last, beats: last.beats + 1 }], updatedAt: Date.now() }
  }
  if (move.steps.length >= MAX_STEPS) return move
  return { ...move, steps: [...move.steps, { motion, beats: 1 }], updatedAt: Date.now() }
}

/** Takes the last beat back off. A move always keeps at least one. */
export function undoStep(move: Move): Move {
  const last = move.steps[move.steps.length - 1]
  if (!last) return move
  if (last.beats > 1) {
    return {
      ...move,
      steps: [...move.steps.slice(0, -1), { ...last, beats: last.beats - 1 }],
      updatedAt: Date.now(),
    }
  }
  if (move.steps.length === 1) return move
  return { ...move, steps: move.steps.slice(0, -1), updatedAt: Date.now() }
}

/** Total length of one run of the move, in milliseconds. */
export function moveLength(move: Move): number {
  return move.steps.reduce((total, step) => total + step.beats, 0) * move.beatMs
}

/** Which built-in motion a move is doing at `seconds` into it. */
export function moveMotionAt(move: Move, seconds: number): MotionName {
  const total = moveLength(move)
  if (total <= 0) return move.steps[0]?.motion ?? 'idle'
  const safe = Number.isFinite(seconds) ? seconds : 0
  const at = ((safe * 1000) % total + total) % total
  let walked = 0
  for (const step of move.steps) {
    walked += step.beats * move.beatMs
    if (at < walked) return step.motion
  }
  return move.steps[move.steps.length - 1]?.motion ?? 'idle'
}

/**
 * How far through the current step the move is, 0 to 1.
 *
 * The renderer needs this because a move must not restart its motion on every
 * frame: a walk step should read as one continuous walk, not a stutter at 30 fps.
 */
export function moveStepAt(
  move: Move,
  seconds: number,
): { motion: MotionName; through: number; elapsedMs: number } {
  const total = moveLength(move)
  const motion = moveMotionAt(move, seconds)
  if (total <= 0) return { motion, through: 0, elapsedMs: 0 }
  const safe = Number.isFinite(seconds) ? seconds : 0
  const at = ((safe * 1000) % total + total) % total
  let walked = 0
  for (const step of move.steps) {
    const span = step.beats * move.beatMs
    if (at < walked + span) {
      return { motion: step.motion, through: (at - walked) / span, elapsedMs: at - walked }
    }
    walked += span
  }
  return { motion, through: 0, elapsedMs: 0 }
}

/** A plain sentence for a move, used beside its name. */
export function moveHint(move: Move): string {
  return move.steps
    .map((step) => {
      const label = motionByName(step.motion).label.toLowerCase()
      return step.beats > 1 ? `${label} ×${step.beats}` : label
    })
    .join(' → ')
}

/**
 * What an actor is doing at `seconds`, move or plain motion.
 *
 * Lives here, not in the renderer, so the rule that a deleted move falls back to the
 * actor's own motion can be checked without a canvas. `seconds` restarts at each step
 * of a move, which is what makes a walk step read as one continuous walk.
 */
export function resolveActorMotion(
  actor: { motion: MotionName; moveId?: string; kind?: 'character' | 'prop' },
  seconds: number,
  moves?: Map<string, Move> | Move[],
): { motion: MotionName; seconds: number } {
  // A prop is furniture: whatever it carries, it stands still.
  if (actor.kind === 'prop') return { motion: 'idle', seconds }
  const move = actor.moveId
    ? Array.isArray(moves)
      ? moves.find((item) => item.id === actor.moveId)
      : moves?.get(actor.moveId)
    : undefined
  if (!move) return { motion: actor.motion, seconds }
  const step = moveStepAt(move, seconds)
  return { motion: step.motion, seconds: step.elapsedMs / 1000 }
}
