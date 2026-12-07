import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BEAT_MS,
  MAX_BEAT_MS,
  MAX_STEPS,
  MIN_BEAT_MS,
  addStep,
  clampBeat,
  moveHint,
  moveLength,
  moveMotionAt,
  moveStepAt,
  newMove,
  resolveActorMotion,
  readMove,
  undoStep,
  type Move,
} from '../src/lib/motions'
import { addActor, newCartoon, sceneFromShot, updateShot, type Cartoon } from '../src/lib/cartoon'
import {
  MOVE_PRESETS,
  detachMove,
  keepScene,
  moveFor,
  moveFromPreset,
  moveIsFull,
  moveUseCount,
  sceneCastCount,
  untap,
  useScene,
} from '../src/lib/world'

/** A cartoon with one person on the stage. */
function staged(): { cartoon: Cartoon; shotId: string; actorId: string } {
  const blank = newCartoon()
  const shotId = blank.shots[0].id
  const cartoon = addActor(blank, shotId, 'c1')
  return { cartoon, shotId, actorId: cartoon.shots[0].actors[0].id }
}

describe('a move she invents', () => {
  it('starts usable rather than empty', () => {
    const move = newMove()
    expect(move.steps.length).toBeGreaterThan(0)
    expect(move.beatMs).toBe(DEFAULT_BEAT_MS)
    expect(moveLength(move)).toBeGreaterThan(0)
  })

  it('starts from a preset, so one tap gives a real routine', () => {
    MOVE_PRESETS.forEach((_, index) => {
      const move = moveFromPreset(index)
      expect(move.steps.length).toBeGreaterThan(0)
      expect(moveLength(move)).toBeGreaterThan(0)
    })
  })

  it('falls back to the first preset for an unknown index', () => {
    expect(moveFromPreset(99).steps).toEqual(moveFromPreset(0).steps)
  })

  it('grows a repeated tap into beats instead of a wall of chips', () => {
    const one = addStep(newMove('Hop', [{ motion: 'bob', beats: 1 }]), 'bob')
    expect(one.steps).toEqual([{ motion: 'bob', beats: 2 }])
  })

  it('adds a different motion as a new step', () => {
    const two = addStep(newMove('Mix', [{ motion: 'bob', beats: 1 }]), 'spin')
    expect(two.steps).toEqual([
      { motion: 'bob', beats: 1 },
      { motion: 'spin', beats: 1 },
    ])
  })

  it('takes steps back but never leaves the move empty', () => {
    const move = newMove('Hop', [{ motion: 'bob', beats: 2 }, { motion: 'pop', beats: 1 }])
    // The last step goes first; the beats of the one before stay put.
    const once = undoStep(move)
    expect(once.steps).toEqual([{ motion: 'bob', beats: 2 }])
    const twice = undoStep(once)
    expect(twice.steps).toEqual([{ motion: 'bob', beats: 1 }])
    expect(untap(twice).steps).toEqual([{ motion: 'bob', beats: 1 }])
  })

  it('stops growing at the step limit', () => {
    let move = newMove('Long', [{ motion: 'bob', beats: 1 }])
    const names = ['spin', 'sway', 'float', 'pop', 'grow', 'shiver', 'dance'] as const
    for (const name of names) move = addStep(move, name)
    expect(moveIsFull(move)).toBe(true)
    expect(addStep(move, 'wave').steps).toHaveLength(MAX_STEPS)
  })

  it('clamps the speed to something watchable', () => {
    expect(clampBeat(10)).toBe(MIN_BEAT_MS)
    expect(clampBeat(10_000)).toBe(MAX_BEAT_MS)
    expect(clampBeat(Number.NaN)).toBe(DEFAULT_BEAT_MS)
  })

  it('plays its steps in order and loops', () => {
    const move: Move = {
      ...newMove('Order', [{ motion: 'wave', beats: 1 }, { motion: 'jump', beats: 1 }]),
      beatMs: 500,
    }
    expect(moveMotionAt(move, 0)).toBe('wave')
    expect(moveMotionAt(move, 0.6)).toBe('jump')
    // One full run is a second; it starts again rather than falling off the end.
    expect(moveMotionAt(move, 1.1)).toBe('wave')
  })

  it('keeps a step going rather than restarting it every frame', () => {
    const move: Move = {
      ...newMove('Walk', [{ motion: 'walk', beats: 4 }]),
      beatMs: 1000,
    }
    // One step of four beats at 1000 ms: a quarter of a second is a sixteenth in.
    expect(moveStepAt(move, 0.25).through).toBeCloseTo(0.0625)
    expect(moveStepAt(move, 1.5).elapsedMs).toBeCloseTo(1500)
    expect(moveStepAt(move, 4.0).elapsedMs).toBeCloseTo(0)
  })

  it('describes itself in plain words', () => {
    const move = newMove('', [{ motion: 'bob', beats: 2 }, { motion: 'pop', beats: 1 }])
    expect(moveHint(move)).toBe('bob ×2 → pop')
  })

  it('survives a bad or old saved record', () => {
    expect(readMove(null)).toBeNull()
    expect(readMove({ name: 'no id' })).toBeNull()
    const repaired = readMove({
      id: 'm1',
      name: 'Odd',
      beatMs: 99_999,
      steps: [{ motion: 'not-a-motion' }, { motion: 'spin', beats: '3' }],
    })
    expect(repaired?.beatMs).toBe(MAX_BEAT_MS)
    expect(repaired?.steps).toEqual([{ motion: 'spin', beats: 3 }])
  })

  it('gives back a plain step when every step was unreadable', () => {
    const repaired = readMove({ id: 'm2', steps: [{ motion: 'nope' }] })
    expect(repaired?.steps).toEqual([{ motion: 'bob', beats: 1 }])
  })
})

describe('using a move in a cartoon', () => {
  it('finds her move by id, and says nothing for a missing one', () => {
    const move = moveFromPreset(0)
    expect(moveFor(move.id, [move])?.id).toBe(move.id)
    expect(moveFor('gone', [move])).toBeUndefined()
    expect(moveFor(undefined, [move])).toBeUndefined()
  })

  it('counts every actor doing that move across all cartoons', () => {
    const { cartoon, shotId, actorId } = staged()
    const withMove = {
      ...cartoon,
      shots: cartoon.shots.map((shot) =>
        shot.id === shotId
          ? { ...shot, actors: shot.actors.map((actor) => ({ ...actor, moveId: 'm1' })) }
          : shot,
      ),
    }
    expect(moveUseCount([withMove], 'm1')).toBe(1)
    expect(moveUseCount([withMove], 'other')).toBe(0)
    expect(actorId).toBeTruthy()
  })

  it('detaches a deleted move, leaving the actor with a real motion', () => {
    const { cartoon, shotId, actorId } = staged()
    const withMove = {
      ...cartoon,
      shots: cartoon.shots.map((shot) =>
        shot.id === shotId
          ? { ...shot, actors: shot.actors.map((actor) => ({ ...actor, moveId: 'm1', motion: 'walk' as const })) }
          : shot,
      ),
    }
    const [cleaned] = detachMove([withMove], 'm1')
    const actor = cleaned.shots[0].actors[0]
    expect(actor.moveId).toBeUndefined()
    expect(actor.motion).toBe('walk')
    expect(actor.id).toBe(actorId)
  })

  it('leaves a cartoon that does not use the move untouched', () => {
    const { cartoon } = staged()
    const [same] = detachMove([cartoon], 'unused')
    expect(same).toBe(cartoon)
  })
})

describe('keeping a scene', () => {
  it('keeps the place, cast, moves and words', () => {
    const { cartoon, shotId } = staged()
    const withDetails = updateShot(cartoon, shotId, {
      background: 'night',
      name: 'The chase',
    })
    const { scene, reason } = keepScene(withDetails, shotId, '')
    expect(reason).toBeNull()
    expect(scene?.name).toBe('The chase')
    expect(scene?.background).toBe('night')
    expect(scene?.actors).toHaveLength(1)
  })

  it('uses her own words for the name when she types one', () => {
    const { cartoon, shotId } = staged()
    expect(keepScene(cartoon, shotId, ' The forest ').scene?.name).toBe('The forest')
  })

  it('refuses an empty stage instead of keeping nothing', () => {
    const blank = newCartoon()
    const { scene, reason } = keepScene(blank, blank.shots[0].id, 'Empty')
    expect(scene).toBeNull()
    expect(reason).toMatch(/someone on the stage/i)
  })

  it('gives every actor a fresh id in the kept copy', () => {
    const { cartoon, shotId, actorId } = staged()
    const scene = sceneFromShot(cartoon.shots[0], 'Mine')
    expect(scene.actors[0].id).not.toBe(actorId)
    expect(scene.actors[0].characterId).toBe('c1')
    expect(shotId).toBeTruthy()
  })

  it('drops a saved scene onto a stage, replacing what was there', () => {
    const { cartoon, shotId } = staged()
    const scene = keepScene(cartoon, shotId, 'Party').scene!
    const blank = { ...cartoon, shots: cartoon.shots.map((shot) => ({ ...shot, actors: [], lines: [] })) }
    const used = useScene(blank, shotId, scene)
    expect(used.shots[0].actors).toHaveLength(1)
    // The scene name belongs to the cartoon she is in, not to the saved copy.
    expect(used.shots[0].name).toBeUndefined()
  })

  it('relinks who says each line after the copy', () => {
    const { cartoon, shotId } = staged()
    const actorId = cartoon.shots[0].actors[0].id
    const said = updateShot(cartoon, shotId, {
      lines: [{ id: 'l1', speakerId: actorId, text: 'Hello!' }],
    })
    const scene = sceneFromShot(said.shots[0], 'Said')
    const used = useScene(cartoon, shotId, scene)
    const line = used.shots[0].lines[0]
    expect(line.text).toBe('Hello!')
    expect(line.speakerId).toBe(used.shots[0].actors[0].id)
  })

  it('refuses to empty a stage with an empty saved scene', () => {
    const { cartoon, shotId } = staged()
    const empty = { ...sceneFromShot(cartoon.shots[0], 'None'), actors: [] }
    expect(useScene(cartoon, shotId, empty)).toBe(cartoon)
  })

  it('reports how many of her cast a saved scene places', () => {
    const { cartoon, shotId } = staged()
    expect(sceneCastCount(sceneFromShot(cartoon.shots[0], 'One'))).toBe(1)
  })
})

describe('what an actor actually does', () => {
  const walkAbout = () => ({
    ...newMove('Walk about', [{ motion: 'walk', beats: 2 }, { motion: 'spin', beats: 1 }]),
    beatMs: 1000,
  })

  it('plays the plain motion when there is no move', () => {
    expect(resolveActorMotion({ motion: 'dance' }, 1.2, [])).toEqual({
      motion: 'dance',
      seconds: 1.2,
    })
  })

  it('plays her move instead of the plain motion', () => {
    const move = walkAbout()
    expect(resolveActorMotion({ motion: 'idle', moveId: move.id }, 0.4, [move]).motion).toBe('walk')
    expect(resolveActorMotion({ motion: 'idle', moveId: move.id }, 2.4, [move]).motion).toBe('spin')
  })

  it('falls back to the plain motion when the move was deleted', () => {
    expect(resolveActorMotion({ motion: 'wave', moveId: 'gone' }, 0.5, []).motion).toBe('wave')
  })

  it('keeps a prop still whatever it carries', () => {
    const move = walkAbout()
    const prop = { motion: 'walk' as const, moveId: move.id, kind: 'prop' as const }
    expect(resolveActorMotion(prop, 0.4, [move]).motion).toBe('idle')
  })

  it('accepts a Map as well as a list, for the hot render path', () => {
    const move = walkAbout()
    const index = new Map([[move.id, move]])
    expect(resolveActorMotion({ motion: 'idle', moveId: move.id }, 0.1, index).motion).toBe('walk')
  })
})
