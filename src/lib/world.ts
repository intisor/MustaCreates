/**
 * Small, pure decisions about her moves and saved scenes.
 *
 * Kept out of the screens so the rules that matter — a new move is never empty, a
 * move disappeared must not freeze her actor, a saved scene whose cast is gone is
 * still usable — can be read and tested without a browser.
 */

import type { Cartoon, SavedScene } from './cartoon'
import { MAX_SAVED_ACTORS, applyScene, sceneFromShot, shotName } from './cartoon'
import type { Move, MoveStep } from './motions'
import { MAX_STEPS, addStep, newMove, readMove, undoStep } from './motions'

/** One tap. Chosen to look like a real performance from the very first try. */
export const MOVE_PRESETS: { label: string; steps: MoveStep[]; beatMs: number }[] = [
  { label: 'Hopping', steps: [{ motion: 'bob', beats: 2 }, { motion: 'pop', beats: 1 }], beatMs: 380 },
  { label: 'Sneaking', steps: [{ motion: 'walk', beats: 3 }, { motion: 'shiver', beats: 1 }], beatMs: 620 },
  { label: 'Saying hello', steps: [{ motion: 'wave', beats: 2 }, { motion: 'idle', beats: 1 }], beatMs: 900 },
  { label: 'Dizzy', steps: [{ motion: 'spin', beats: 2 }, { motion: 'sway', beats: 1 }], beatMs: 700 },
  { label: 'Floating away', steps: [{ motion: 'float', beats: 2 }, { motion: 'grow', beats: 1 }], beatMs: 1100 },
  { label: 'Nervous', steps: [{ motion: 'shiver', beats: 3 }, { motion: 'jump', beats: 1 }], beatMs: 260 },
]

/**
 * A move for a preset, so "Hopping" is one tap rather than four steps of setup.
 *
 * The name is blank: the sheet fills in the preset's label as a *suggestion*, and she
 * can type her own. A move always exists as soon as a preset is picked, which is what
 * keeps her from staring at an empty list.
 */
export function moveFromPreset(index: number): Move {
  const preset = MOVE_PRESETS[index] ?? MOVE_PRESETS[0]
  return {
    ...newMove('', preset.steps),
    beatMs: preset.beatMs,
  }
}

/** One motion tap on the move builder. Never throws away the last step. */
export function tapMotion(move: Move, motion: MoveStep['motion']): Move {
  return addStep(move, motion)
}

/** The undo button on the move builder. */
export function untap(move: Move): Move {
  return undoStep(move)
}

/** True when the builder has no room for another step. */
export function moveIsFull(move: Move): boolean {
  return move.steps.length >= MAX_STEPS
}

/**
 * The move to paint with, or undefined when it has been deleted.
 *
 * An actor whose move is gone falls back to its own plain motion, so deleting a move
 * leaves her cartoons working rather than frozen in a pose nobody chose.
 */
export function moveFor(moveId: string | undefined, moves: Move[]): Move | undefined {
  if (!moveId) return undefined
  return moves.find((move) => move.id === moveId)
}

/** How many actors across every cartoon use a move. Used before deleting one. */
export function moveUseCount(cartoons: Cartoon[], moveId: string): number {
  let count = 0
  for (const cartoon of cartoons) {
    for (const shot of cartoon.shots) {
      for (const actor of shot.actors) {
        if (actor.moveId === moveId) count += 1
      }
    }
  }
  return count
}

/**
 * Takes a deleted move off every actor.
 *
 * The actor keeps whatever plain motion it had, which is always a real motion, so this
 * can never leave a character doing nothing at all.
 */
export function detachMove(cartoons: Cartoon[], moveId: string): Cartoon[] {
  return cartoons.map((cartoon) => {
    let changed = false
    const shots = cartoon.shots.map((shot) => {
      const actors = shot.actors.map((actor) => {
        if (actor.moveId !== moveId) return actor
        changed = true
        const { moveId: _gone, ...rest } = actor
        return rest
      })
      return changed ? { ...shot, actors } : shot
    })
    return changed ? { ...cartoon, shots, updatedAt: Date.now() } : cartoon
  })
}

/**
 * Keeps the current stage as a scene she can use again.
 *
 * Refuses an empty stage: saving "nothing" gives her a chip that erases whatever she
 * taps it on, which reads as a bug. The screen turns this into a plain sentence.
 */
export function keepScene(
  cartoon: Cartoon,
  shotId: string,
  name: string,
): { scene: SavedScene | null; reason: string | null } {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return { scene: null, reason: 'There is no scene to keep yet.' }
  if (shot.actors.length === 0) {
    return { scene: null, reason: 'Put someone on the stage first, then keep the scene.' }
  }
  return { scene: sceneFromShot(shot, name || shotName(shot.name)), reason: null }
}

/**
 * Puts a saved scene into the cartoon she is editing, keeping the scene name.
 *
 * An empty saved scene is refused for the same reason it is never saved: using it
 * would silently empty her stage.
 */
export function useScene(cartoon: Cartoon, shotId: string, scene: SavedScene): Cartoon {
  if (scene.actors.length === 0) return cartoon
  return applyScene(cartoon, shotId, scene)
}

/** How many of her cast a saved scene will actually place. */
export function sceneCastCount(scene: SavedScene): number {
  return Math.min(scene.actors.length, MAX_SAVED_ACTORS)
}

/**
 * Reads a move back from a backup or an older app, so importing never drops one.
 * Returns null for anything unusable, which the caller skips.
 */
export function adoptMove(value: unknown): Move | null {
  return readMove(value)
}
