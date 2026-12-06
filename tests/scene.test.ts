import { describe, expect, it } from 'vitest'
import {
  BACKGROUNDS,
  UNTITLED_CARTOON,
  addActor,
  backgroundByName,
  clamp01,
  moveActor,
  newScene,
  nextSpot,
  pruneScene,
  readScene,
  removeActor,
  sceneTitle,
  sceneWords,
  toggleSpeaker,
  type Actor,
  type Scene,
} from '../src/lib/scene'

function baseScene(): Scene {
  return {
    id: 's1',
    title: 'Zara and the Moon',
    actors: [],
    words: '',
    speakerId: null,
    background: 'paper',
    createdAt: 0,
    updatedAt: 0,
  }
}

describe('newScene', () => {
  it('starts empty, on paper, with nothing said', () => {
    const scene = newScene(1000)
    expect(scene.actors).toEqual([])
    expect(scene.background).toBe('paper')
    expect(scene.words).toBe('')
    expect(scene.speakerId).toBeNull()
    expect(scene.createdAt).toBe(1000)
    expect(scene.id).toMatch(/[0-9a-f-]{20,}/)
  })
})

describe('addActor', () => {
  it('puts the first actor in the middle, standing on the floor', () => {
    const scene = addActor(baseScene(), 'c1', true, 'a1')
    expect(scene.actors).toHaveLength(1)
    expect(scene.actors[0].x).toBe(0.5)
    expect(scene.actors[0].y).toBe(0.94)
    expect(scene.actors[0].facing).toBe(1)
    expect(scene.actors[0].characterId).toBe('c1')
  })

  it('uses idle for a character with bones and bob without', () => {
    expect(addActor(baseScene(), 'c1', true, 'a1').actors[0].motion).toBe('idle')
    expect(addActor(baseScene(), 'c1', false, 'a1').actors[0].motion).toBe('bob')
  })

  it('never stacks actors on the same spot', () => {
    let scene = baseScene()
    for (const [index, id] of ['c1', 'c2', 'c3', 'c4'].entries()) {
      scene = addActor(scene, id, true, `a${index}`)
    }
    const xs = scene.actors.map((actor) => actor.x)
    expect(new Set(xs).size).toBe(4)
    for (const x of xs) expect(x).toBeGreaterThanOrEqual(0)
    for (const x of xs) expect(x).toBeLessThanOrEqual(1)
  })

  it('keeps the same character twice: twins and crowds are fine', () => {
    let scene = addActor(baseScene(), 'c1', true, 'a1')
    scene = addActor(scene, 'c1', true, 'a2')
    expect(scene.actors.map((actor) => actor.id)).toEqual(['a1', 'a2'])
  })
})

describe('nextSpot', () => {
  it('returns a usable spot even when every slot is taken', () => {
    const crowded: Actor[] = [0.5, 0.27, 0.73, 0.38, 0.62, 0.14, 0.86].map((x, index) => ({
      id: `a${index}`,
      characterId: 'c1',
      x,
      y: 0.94,
      scale: 0.5,
      motion: 'idle',
      hasBones: true,
      facing: 1,
    }))
    const spot = nextSpot(crowded)
    expect(spot.x).toBeGreaterThanOrEqual(0)
    expect(spot.x).toBeLessThanOrEqual(1)
    expect(spot.scale).toBeGreaterThan(0)
  })
})

describe('moveActor', () => {
  it('moves one actor and leaves the others', () => {
    let scene = addActor(baseScene(), 'c1', true, 'a1')
    scene = addActor(scene, 'c2', true, 'a2')
    scene = moveActor(scene, 'a1', { x: 0.2, y: 0.8 })
    expect(scene.actors[0]).toMatchObject({ x: 0.2, y: 0.8 })
    expect(scene.actors[1].x).toBe(0.27)
  })

  it('keeps positions on the stage even if a drag overshoots', () => {
    let scene = addActor(baseScene(), 'c1', true, 'a1')
    scene = moveActor(scene, 'a1', { x: -3, y: 9 })
    expect(scene.actors[0].x).toBe(0)
    expect(scene.actors[0].y).toBe(1)
  })

  it('refuses to make an actor invisible or enormous', () => {
    let scene = addActor(baseScene(), 'c1', true, 'a1')
    scene = moveActor(scene, 'a1', { scale: 0 })
    expect(scene.actors[0].scale).toBe(0.22)
    scene = moveActor(scene, 'a1', { scale: 99 })
    expect(scene.actors[0].scale).toBe(1.15)
  })

  it('touches updatedAt so the gallery order changes', () => {
    let scene = addActor(baseScene(), 'c1', true, 'a1')
    scene = { ...scene, updatedAt: 5 }
    expect(moveActor(scene, 'a1', { x: 0.1 }).updatedAt).toBeGreaterThan(5)
  })
})

describe('removeActor', () => {
  it('takes the actor out', () => {
    let scene = addActor(baseScene(), 'c1', true, 'a1')
    scene = addActor(scene, 'c2', true, 'a2')
    scene = removeActor(scene, 'a1')
    expect(scene.actors.map((actor) => actor.id)).toEqual(['a2'])
  })

  it('clears the bubble when the speaker leaves', () => {
    let scene = addActor(baseScene(), 'c1', true, 'a1')
    scene = toggleSpeaker(scene, 'a1')
    expect(scene.speakerId).toBe('a1')
    expect(removeActor(scene, 'a1').speakerId).toBeNull()
  })

  it('leaves a bubble spoken by somebody else alone', () => {
    let scene = addActor(baseScene(), 'c1', true, 'a1')
    scene = addActor(scene, 'c2', true, 'a2')
    scene = toggleSpeaker(scene, 'a2')
    expect(removeActor(scene, 'a1').speakerId).toBe('a2')
  })
})

describe('toggleSpeaker', () => {
  it('picks a speaker, then unpicks them', () => {
    let scene = addActor(baseScene(), 'c1', true, 'a1')
    scene = toggleSpeaker(scene, 'a1')
    expect(scene.speakerId).toBe('a1')
    scene = toggleSpeaker(scene, 'a1')
    expect(scene.speakerId).toBeNull()
  })

  it('swaps the speaker in one tap', () => {
    let scene = addActor(baseScene(), 'c1', true, 'a1')
    scene = addActor(scene, 'c2', true, 'a2')
    scene = toggleSpeaker(scene, 'a1')
    scene = toggleSpeaker(scene, 'a2')
    expect(scene.speakerId).toBe('a2')
  })
})

describe('pruneScene', () => {
  it('drops actors whose character was deleted', () => {
    let scene = addActor(baseScene(), 'gone', true, 'a1')
    scene = addActor(scene, 'kept', true, 'a2')
    const pruned = pruneScene(scene, ['kept'])
    expect(pruned.actors.map((actor) => actor.id)).toEqual(['a2'])
  })

  it('returns the same object when nothing changed, so no needless save', () => {
    const scene = addActor(baseScene(), 'kept', true, 'a1')
    expect(pruneScene(scene, ['kept'])).toBe(scene)
  })

  it('clears a bubble from a deleted character', () => {
    let scene = addActor(baseScene(), 'gone', true, 'a1')
    scene = toggleSpeaker(scene, 'a1')
    expect(pruneScene(scene, []).speakerId).toBeNull()
  })
})

describe('readScene', () => {
  it('reads back a scene it wrote', () => {
    let scene = addActor(newScene(5), 'c1', true, 'a1')
    scene = { ...scene, title: 'Moon', words: 'Hello', background: 'night' }
    const read = readScene(JSON.parse(JSON.stringify(scene)))
    expect(read).not.toBeNull()
    expect(read?.title).toBe('Moon')
    expect(read?.words).toBe('Hello')
    expect(read?.background).toBe('night')
    expect(read?.actors).toHaveLength(1)
  })

  it('refuses junk instead of throwing', () => {
    expect(readScene(null)).toBeNull()
    expect(readScene('nope')).toBeNull()
    expect(readScene({})).toBeNull()
    expect(readScene({ id: 42 })).toBeNull()
  })

  it('repairs a damaged scene rather than losing it', () => {
    const read = readScene({
      id: 's1',
      title: undefined,
      actors: 'not a list',
      background: 'volcano',
      createdAt: 'soon',
    })
    expect(read).not.toBeNull()
    expect(read?.title).toBe('')
    expect(read?.actors).toEqual([])
    expect(read?.background).toBe('paper')
    expect(read?.createdAt).toBe(0)
  })

  it('skips actors that make no sense but keeps the rest', () => {
    const read = readScene({
      id: 's1',
      actors: [
        { id: 'a1', characterId: 'c1', x: 0.2 },
        { id: 'broken' },
        { characterId: 'c2' },
        null,
      ],
    })
    expect(read?.actors).toHaveLength(1)
    expect(read?.actors[0].id).toBe('a1')
  })

  it('clamps a stored position that is off-stage', () => {
    const read = readScene({ id: 's1', actors: [{ id: 'a', characterId: 'c', x: 5, y: -2 }] })
    expect(read?.actors[0].x).toBe(1)
    expect(read?.actors[0].y).toBe(0)
  })
})

describe('backgrounds', () => {
  it('gives every background a readable ink colour', () => {
    for (const background of BACKGROUNDS) {
      expect(background.css.length).toBeGreaterThan(3)
      expect(background.ink).toMatch(/^#[0-9a-f]{6}$/i)
    }
  })

  it('falls back to paper for an unknown name', () => {
    expect(backgroundByName('lava').name).toBe('paper')
    expect(backgroundByName(undefined).name).toBe('paper')
  })
})

describe('sceneTitle', () => {
  it('uses the name she typed', () => {
    expect(sceneTitle({ title: 'Zara and the Moon' })).toBe('Zara and the Moon')
  })

  it('falls back for an untitled or blank cartoon', () => {
    expect(sceneTitle({ title: '' })).toBe(UNTITLED_CARTOON)
    expect(sceneTitle({ title: '   ' })).toBe(UNTITLED_CARTOON)
  })
})

describe('clamp01 and sceneWords', () => {
  it('clamps both ends', () => {
    expect(clamp01(-1)).toBe(0)
    expect(clamp01(0.4)).toBe(0.4)
    expect(clamp01(2)).toBe(1)
  })

  it('treats a spaces-only bubble as no bubble', () => {
    expect(sceneWords({ ...baseScene(), words: '   ' })).toBe('')
    expect(sceneWords({ ...baseScene(), words: '  Hi!  ' })).toBe('Hi!')
  })
})
