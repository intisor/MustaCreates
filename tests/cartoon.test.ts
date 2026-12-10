import { describe, expect, it } from 'vitest'
import {
  DEFAULT_HOLD_MS,
  MAX_HOLD_MS,
  MIN_HOLD_MS,
  UNTITLED_CARTOON,
  addActor,
  addShot,
  cartoonDuration,
  cartoonTitle,
  clampHold,
  duplicateShot,
  ensureShots,
  indexOfShot,
  leadCharacterId,
  suggestedCartoonTitle,
  starterCartoon,
  starterShots,
  shotName,
  STARTERS,
  legacySceneToCartoon,
  moveActor,
  moveShot,
  newCartoon,
  newShot,
  nextSpot,
  ACTOR_BOX_HEIGHT,
  CROWD_ROWS,
  ROW_SHRINK,
  MIN_SCALE,
  clampDropSpot,
  minActorY,
  addLine,
  crowdScale,
  moveActorToShot,
  removeLine,
  setAllMotions,
  speakingLines,
  updateLine,
  pruneActor,
  pruneCartoon,
  clearBackdrop,
  PROP_MOTION,
  readCartoon,
  removeActor,
  removeShot,
  setLine,
  shotAtTime,
  shotWords,
  toggleSpeaker,
  updateShot,
  type Cartoon,
} from '../src/lib/cartoon'
import { newScene } from '../src/lib/scene'

function base(): Cartoon {
  const cartoon = newCartoon(1000, 'cart1')
  // A fixed shot id keeps the fixture comparable across calls.
  return { ...cartoon, shots: [{ ...cartoon.shots[0], id: 'shot1' }] }
}

describe('newCartoon', () => {
  it('starts with one empty shot and an editable title', () => {
    const cartoon = base()
    expect(cartoon.shots).toHaveLength(1)
    expect(cartoon.shots[0].actors).toEqual([])
    expect(cartoon.shots[0].lines).toEqual([])
    expect(cartoon.shots[0].background).toBe('paper')
    expect(cartoon.shots[0].holdMs).toBe(DEFAULT_HOLD_MS)
    expect(cartoon.createdAt).toBe(1000)
  })

  it('never shows an unnamed cartoon as blank', () => {
    expect(cartoonTitle({ title: '   ' })).toBe(UNTITLED_CARTOON)
    expect(cartoonTitle({ title: ' Moon walk ' })).toBe('Moon walk')
  })
})

describe('ensureShots', () => {
  it('gives a shotless cartoon one empty shot', () => {
    const empty = { ...base(), shots: [] }
    expect(ensureShots(empty).shots).toHaveLength(1)
  })

  it('leaves a normal cartoon untouched, identity included', () => {
    const cartoon = base()
    expect(ensureShots(cartoon)).toBe(cartoon)
  })
})

describe('addActor / moveActor / removeActor', () => {
  it('places the first actor in the middle, standing on the floor', () => {
    const cartoon = addActor(base(), base().shots[0].id, 'c1', 'a1')
    const actor = cartoon.shots[0].actors[0]
    expect(actor.x).toBe(0.5)
    expect(actor.y).toBe(0.95)
    expect(actor.scale).toBe(0.52)
    expect(actor.facing).toBe(1)
    expect(actor.motion).toBe('idle')
    expect(actor.characterId).toBe('c1')
  })

  it('spreads later actors away from the middle', () => {
    const shotId = base().shots[0].id
    const one = addActor(base(), shotId, 'c1', 'a1')
    const two = addActor(one, shotId, 'c2', 'a2')
    expect(two.shots[0].actors[1].x).toBe(0.28)
  })

  it('drops a character exactly where the finger was', () => {
    const shotId = base().shots[0].id
    const cartoon = addActor(base(), shotId, 'c1', 'a1', { x: 0.12, y: 0.7 })
    expect(cartoon.shots[0].actors[0]).toMatchObject({ x: 0.12, y: 0.7 })
  })

  it('never drops anyone off the stage', () => {
    const shotId = base().shots[0].id
    const cartoon = addActor(base(), shotId, 'c1', 'a1', { x: 3, y: -2 })
    const actor = cartoon.shots[0].actors[0]
    expect(actor.x).toBe(1)
    // Not 0: with her head above her feet, y=0 would put her face off the top.
    expect(actor.y).toBe(minActorY(actor.scale))
  })

  it('keeps her whole head on stage however high she is dropped', () => {
    const shotId = base().shots[0].id
    for (const dropY of [-1, 0, 0.1, 0.3]) {
      const cartoon = addActor(base(), shotId, 'c1', 'a1', { x: 0.5, y: dropY })
      const actor = cartoon.shots[0].actors[0]
      // Her drawn box runs from `y - 0.94 * scale` to `y`.
      const headTop = actor.y - ACTOR_BOX_HEIGHT * actor.scale
      expect(headTop, `drop at ${dropY}`).toBeGreaterThanOrEqual(-1e-9)
    }
  })

  it('lets a big character stand about where a small one can', () => {
    // A 0.52 actor has to stand lower than a 0.2 one, because she is taller.
    expect(minActorY(0.52)).toBeGreaterThan(minActorY(0.2))
    expect(minActorY(0.52)).toBeCloseTo(0.489, 3)
  })

  it('growing someone with Size never pushes her head off the top', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1', { x: 0.5, y: 0.6 })
    cartoon = moveActor(cartoon, shotId, 'a1', { scale: 1.1 })
    const actor = cartoon.shots[0].actors[0]
    expect(actor.y - ACTOR_BOX_HEIGHT * actor.scale).toBeGreaterThanOrEqual(-1e-9)
  })

  it('keeps a crowd: a dozen actors all get a spot, and none of the first six collide', () => {
    const shotId = base().shots[0].id
    let cartoon = base()
    for (let index = 0; index < 12; index += 1) {
      cartoon = addActor(cartoon, shotId, `c${index}`, `a${index}`)
    }
    const actors = cartoon.shots[0].actors
    expect(actors).toHaveLength(12)
    // The first six are spread; after that, nobody is stacked exactly on top.
    const firstSix = actors.slice(0, 6).map((actor) => actor.x)
    expect(new Set(firstSix.map((x) => x.toFixed(2))).size).toBe(6)
    expect(new Set(actors.map((actor) => `${actor.x.toFixed(2)}:${actor.y.toFixed(2)}`)).size).toBe(12)
  })

  it('fills the front row before starting a back row', () => {
    const shotId = base().shots[0].id
    let cartoon = base()
    for (let index = 0; index < 10; index += 1) {
      cartoon = addActor(cartoon, shotId, `c${index}`, `a${index}`)
    }
    const actors = cartoon.shots[0].actors
    const front = actors.slice(0, 5).map((actor) => actor.y)
    const back = actors.slice(5).map((actor) => actor.y)
    expect(new Set(front)).toEqual(new Set([0.95]))
    // The second row stands behind the first, so it is smaller and higher up.
    expect(Math.max(...back)).toBeLessThan(Math.min(...front))
    expect(actors[6].scale).toBeLessThan(actors[2].scale)
  })

  it('squeezes anybody in, even a cast of forty', () => {
    const shotId = base().shots[0].id
    let cartoon = base()
    for (let index = 0; index < 40; index += 1) {
      cartoon = addActor(cartoon, shotId, `c${index}`, `a${index}`)
    }
    const actors = cartoon.shots[0].actors
    expect(new Set(actors.map((actor) => `${actor.x.toFixed(3)}:${actor.y.toFixed(3)}`)).size).toBe(40)
    for (const actor of actors) {
      expect(actor.x).toBeGreaterThanOrEqual(0)
      expect(actor.x).toBeLessThanOrEqual(1)
      // Back rows are drawn smaller, but never below the minimum.
      expect(actor.scale).toBeGreaterThanOrEqual(MIN_SCALE)
    }
  })

  it('stacks rows far enough apart that a back face is not behind a front head', () => {
    // The drawn box is 0.94 * scale tall and the head is about 0.3 * scale.
    for (let row = 1; row < CROWD_ROWS.length; row += 1) {
      const frontY = CROWD_ROWS[row - 1].y
      const backY = CROWD_ROWS[row].y
      const frontScale = crowdScale((row - 1) * 5) * (1 - ROW_SHRINK * (row - 1))
      const backScale = crowdScale(row * 5) * (1 - ROW_SHRINK * row)
      const frontHeadTop = frontY - ACTOR_BOX_HEIGHT * frontScale
      // Her eyes sit about 0.84 * scale above her feet. A chin tucked behind the
      // person in front is fine — that is what a crowd looks like — but if her eyes
      // are behind the front head, she reads as decapitated.
      const backEyes = backY - 0.84 * backScale
      expect(backEyes, `row ${row + 1} eyes vs row ${row} head`).toBeLessThanOrEqual(frontHeadTop)
    }
  })

  it('makes each row further back a little smaller', () => {
    let cartoon = base()
    const shotId = cartoon.shots[0].id
    for (let index = 0; index < 10; index += 1) {
      cartoon = addActor(cartoon, shotId, `c${index}`, `a${index}`)
    }
    const actors = cartoon.shots[0].actors
    expect(actors[5].scale).toBeLessThan(actors[0].scale)
    expect(actors[5].y).toBeLessThan(actors[0].y)
  })

  it('shrinks each newcomer so the crowd still fits', () => {
    expect(crowdScale(0)).toBe(0.52)
    expect(crowdScale(9)).toBeLessThan(crowdScale(1))
    expect(crowdScale(99)).toBe(0.24)
  })

  it('clamps positions and sizes that come out of a drag', () => {
    const shotId = base().shots[0].id
    const cartoon = addActor(base(), shotId, 'c1', 'a1')
    const far = moveActor(cartoon, shotId, 'a1', { x: 4, y: -2, scale: 9 })
    const actor = far.shots[0].actors[0]
    expect(actor.x).toBe(1)
    expect(actor.scale).toBe(1)
    // Clamped to the tallest she may stand, not to 0.
    expect(actor.y).toBe(minActorY(1))
  })

  it('taking an actor off the stage also frees the bubble', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1')
    cartoon = setLine(cartoon, shotId, { text: 'Hi', speakerId: 'a1' })
    cartoon = removeActor(cartoon, shotId, 'a1')
    expect(cartoon.shots[0].actors).toHaveLength(0)
    // A line with no speaker is a narrator box, so the words survive.
    expect(cartoon.shots[0].lines[0].speakerId).toBeNull()
    expect(cartoon.shots[0].lines[0].text).toBe('Hi')
  })

  it('ignores a shot that does not exist', () => {
    const cartoon = base()
    expect(addActor(cartoon, 'nope', 'c1')).toBe(cartoon)
  })
})

describe('lines', () => {
  it('an empty line leaves no bubble behind', () => {
    const shotId = base().shots[0].id
    const cartoon = setLine(base(), shotId, { text: '   ', speakerId: null })
    expect(cartoon.shots[0].lines).toHaveLength(0)
    expect(shotWords(cartoon.shots[0])).toBe('')
  })

  it('typing words then choosing a speaker keeps the words', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1')
    cartoon = setLine(cartoon, shotId, { text: 'Look!' })
    cartoon = toggleSpeaker(cartoon, shotId, 'a1')
    expect(cartoon.shots[0].lines[0]).toMatchObject({ text: 'Look!', speakerId: 'a1' })
  })

  it('tapping the same speaker again makes it narration', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1')
    cartoon = setLine(cartoon, shotId, { text: 'Look!', speakerId: 'a1' })
    cartoon = toggleSpeaker(cartoon, shotId, 'a1')
    expect(cartoon.shots[0].lines[0].speakerId).toBeNull()
  })

  it('holds many bubbles in one shot', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1')
    cartoon = addActor(cartoon, shotId, 'c2', 'a2')
    cartoon = addLine(cartoon, shotId, 'a1', 'After you!')
    cartoon = addLine(cartoon, shotId, 'a2', 'No, after you!')
    const lines = cartoon.shots[0].lines
    expect(lines).toHaveLength(2)
    expect(speakingLines(cartoon.shots[0])).toHaveLength(2)
    // Each bubble can be edited on its own.
    const edited = updateLine(cartoon, shotId, lines[1].id, { text: 'Ladies first!' })
    expect(edited.shots[0].lines[1].text).toBe('Ladies first!')
    expect(edited.shots[0].lines[0].text).toBe('After you!')
  })

  it('removing one bubble leaves the others alone', () => {
    const shotId = base().shots[0].id
    let cartoon = addLine(base(), shotId, null, 'Once upon a time', 'l1')
    cartoon = addLine(cartoon, shotId, null, 'The end', 'l2')
    const left = removeLine(cartoon, shotId, 'l1')
    expect(left.shots[0].lines.map((line) => line.text)).toEqual(['The end'])
  })

  it('an abandoned bubble with no words is not shown', () => {
    const shotId = base().shots[0].id
    const cartoon = addLine(base(), shotId, 'a1', '   ')
    expect(speakingLines(cartoon.shots[0])).toHaveLength(0)
  })

  it('keeps every line that has words', () => {
    const shotId = base().shots[0].id
    const cartoon = setLine(base(), shotId, { text: 'One' })
    const two = updateShot(cartoon, shotId, {
      lines: [...cartoon.shots[0].lines, { id: 'l2', speakerId: null, text: 'Two' }],
    })
    expect(shotWords(two.shots[0])).toBe('One\nTwo')
  })
})

describe('shots', () => {
  it('adds a shot after the current one, and says where it landed', () => {
    const first = base()
    const { cartoon, index } = addShot(first, 0, 'night', 'shot2')
    expect(index).toBe(1)
    expect(cartoon.shots).toHaveLength(2)
    expect(cartoon.shots[1]).toMatchObject({ id: 'shot2', background: 'night' })
    expect(indexOfShot(cartoon, 'shot2')).toBe(1)
  })

  it('duplicates a shot with the cast, but without the words', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1')
    cartoon = setLine(cartoon, shotId, { text: 'Hello', speakerId: 'a1' })
    const { cartoon: copied, index } = duplicateShot(cartoon, shotId, 'shot2')
    expect(index).toBe(1)
    const copy = copied.shots[1]
    expect(copy.actors).toHaveLength(1)
    expect(copy.actors[0].characterId).toBe('c1')
    // A repeated line looks like a bug, so the copy starts silent.
    expect(copy.lines).toHaveLength(0)
    // A copied actor gets its own id, so moving one does not move both.
    expect(copy.actors[0].id).not.toBe(cartoon.shots[0].actors[0].id)
  })

  it('moves a shot left and right, and stops at the ends', () => {
    const { cartoon } = addShot(base(), 0, 'paper', 'shot2')
    const moved = moveShot(cartoon, 'shot2', -1)
    expect(moved.shots[0].id).toBe('shot2')
    expect(moveShot(moved, 'shot2', -1)).toBe(moved)
    expect(moveShot(moved, 'shot2', 1).shots[1].id).toBe('shot2')
  })

  it('never deletes the last shot', () => {
    const cartoon = base()
    expect(removeShot(cartoon, cartoon.shots[0].id)).toBe(cartoon)
  })

  it('moves an actor to another shot without leaving a copy behind', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1')
    const withSecond = addShot(cartoon, 0, 'paper', 'shot2').cartoon
    const moved = moveActorToShot(withSecond, shotId, 'a1', 'shot2')
    expect(moved.shots[0].actors).toHaveLength(0)
    expect(moved.shots[1].actors).toHaveLength(1)
    expect(moved.shots[1].actors[0].characterId).toBe('c1')
  })

  it('does not land a moved actor on top of somebody already in that shot', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1', { x: 0.5, y: 0.9 })
    cartoon = addActor(cartoon, shotId, 'c2', 'a2', { x: 0.5, y: 0.9 })
    const withSecond = addShot(cartoon, 0, 'paper', 'shot2').cartoon
    const moved = moveActorToShot(withSecond, shotId, 'a2', 'shot2')
    const arrival = moved.shots[1].actors[0]
    expect(arrival.x).toBe(0.5)
    expect(arrival.y).toBe(0.95)

    // And if the destination is already full of one, she takes the next spot.
    const there = moveActorToShot(moved, shotId, 'a1', 'shot2')
    expect(there.shots[1].actors).toHaveLength(2)
    expect(there.shots[1].actors[1].x).not.toBe(there.shots[1].actors[0].x)
  })

  it('keeps the speech bubbles of everyone left behind', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1')
    cartoon = addLine(cartoon, shotId, 'a1', 'I am leaving')
    const withSecond = addShot(cartoon, 0, 'paper', 'shot2').cartoon
    const moved = moveActorToShot(withSecond, shotId, 'a1', 'shot2')
    // The bubble stays but becomes a narrator box, rather than pointing at nobody.
    expect(moved.shots[0].lines).toHaveLength(1)
    expect(moved.shots[0].lines[0].speakerId).toBeNull()
  })

  it('"everyone dance" makes the whole crowd do it', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1')
    cartoon = addActor(cartoon, shotId, 'c2', 'a2')
    const dancing = setAllMotions(cartoon, shotId, 'dance')
    expect(dancing.shots[0].actors.map((actor) => actor.motion)).toEqual(['dance', 'dance'])
  })

  it('deleting a shot keeps at least one behind', () => {
    const { cartoon } = addShot(base(), 0, 'paper', 'shot2')
    const left = removeShot(cartoon, 'shot2')
    expect(left.shots).toHaveLength(1)
    expect(left.shots[0].id).toBe(cartoon.shots[0].id)
  })
})

describe('timing', () => {
  it('clamps a hold to something watchable', () => {
    expect(clampHold(0)).toBe(MIN_HOLD_MS)
    expect(clampHold(99_999)).toBe(MAX_HOLD_MS)
    expect(clampHold(Number.NaN)).toBe(DEFAULT_HOLD_MS)
    expect(clampHold(2600.4)).toBe(2600)
  })

  it('adds the holds up to the length of the cartoon', () => {
    let cartoon = base()
    cartoon = updateShot(cartoon, cartoon.shots[0].id, { holdMs: 2000 })
    cartoon = addShot(cartoon, 0, 'paper', 'shot2').cartoon
    cartoon = updateShot(cartoon, 'shot2', { holdMs: 1500 })
    expect(cartoonDuration(cartoon)).toBe(3500)
  })

  it('finds the shot showing at a moment', () => {
    let cartoon = base()
    cartoon = updateShot(cartoon, cartoon.shots[0].id, { holdMs: 1000 })
    cartoon = addShot(cartoon, 0, 'paper', 'shot2').cartoon
    cartoon = updateShot(cartoon, 'shot2', { holdMs: 1000 })

    expect(shotAtTime(cartoon, 0).index).toBe(0)
    expect(shotAtTime(cartoon, 999).index).toBe(0)
    expect(shotAtTime(cartoon, 1000).index).toBe(1)
    expect(shotAtTime(cartoon, 1200)).toMatchObject({ index: 1, into: 200 })
    // Past the end, hold the last shot rather than flashing back to the start.
    expect(shotAtTime(cartoon, 50_000).index).toBe(1)
  })
})

describe('scene names', () => {
  it('gives every new scene a name she can read', () => {
    const shotId = base().shots[0].id
    const { cartoon } = addShot(base(), 0, 'paper')
    expect(cartoon.shots).toHaveLength(2)
    expect(shotName(cartoon.shots[1].name)).toBe('Scene 2')
    // A copy says it is a copy, so two cards never look identical.
    const { cartoon: copied } = duplicateShot(base(), shotId)
    expect(shotName(copied.shots[1].name)).toBe('New scene copy')
  })

  it('falls back for old records with no name', () => {
    expect(shotName(undefined)).toBe('New scene')
    expect(shotName('   ')).toBe('New scene')
    // In the strip an unnamed scene takes its number, so no card reads "New scene".
    expect(shotName(undefined, 0)).toBe('Scene 1')
    expect(shotName('  ', 4)).toBe('Scene 5')
    expect(shotName(' The chase ')).toBe('The chase')
  })

  it('keeps names through a save and reload', () => {
    const { cartoon } = addShot(base(), 0, 'paper')
    const read = readCartoon(JSON.parse(JSON.stringify(cartoon)))
    expect(read?.shots[1].name).toBe('Scene 2')
  })
})

describe('scene starters', () => {
  it('casts her own characters and puts words in the first mouth', () => {
    for (const starter of STARTERS) {
      const shots = starterShots(starter.name, ['c1', 'c2'])
      expect(shots).toHaveLength(1)
      expect(shots[0].actors.length).toBeGreaterThan(0)
      expect(shots[0].actors[0].characterId).toBe('c1')
      expect(shots[0].lines[0]?.speakerId).toBe(shots[0].actors[0].id)
      expect(shots[0].lines[0]?.text.trim()).not.toBe('')
    }
  })

  it('never invents a character that is not in the cast', () => {
    const shots = starterShots('chase', ['c1'])
    expect(shots[0].actors).toHaveLength(1)
    for (const actor of shots[0].actors) expect(actor.characterId).toBe('c1')
  })

  it('keeps every starter inside the stage', () => {
    for (const starter of STARTERS) {
      for (const actor of starterShots(starter.name, ['c1', 'c2'])[0].actors) {
        expect(actor.y - ACTOR_BOX_HEIGHT * actor.scale).toBeGreaterThanOrEqual(-1e-9)
        expect(actor.x).toBeGreaterThanOrEqual(0)
        expect(actor.x).toBeLessThanOrEqual(1)
      }
    }
  })

  it('opens a new cartoon alive when there is a cast, blank when there is not', () => {
    const alive = starterCartoon('dance', ['c1', 'c2'])
    expect(alive.shots[0].actors.length).toBe(2)
    const blank = starterCartoon('dance', [])
    expect(blank.shots[0].actors).toHaveLength(0)
  })
})

describe('suggestedCartoonTitle', () => {
  it('keeps a title she typed', () => {
    expect(suggestedCartoonTitle({ ...base(), title: '  Moon walk ' }, ['Zara'])).toBe('Moon walk')
  })

  it('names a blank cartoon after its lead and the place', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1')
    cartoon = updateShot(cartoon, shotId, { background: 'grass' })
    expect(suggestedCartoonTitle(cartoon, ['Zara'])).toBe('Zara in the meadow')
    expect(suggestedCartoonTitle(updateShot(cartoon, shotId, { background: 'night' }), ['Zara'])).toBe(
      'Zara at night',
    )
    expect(suggestedCartoonTitle(updateShot(cartoon, shotId, { background: 'space' }), ['Zara'])).toBe(
      'Zara in space',
    )
  })

  it('does not name the plain paper stage', () => {
    const shotId = base().shots[0].id
    const cartoon = addActor(base(), shotId, 'c1', 'a1')
    expect(suggestedCartoonTitle(cartoon, ['Zara'])).toBe("Zara's cartoon")
  })

  it('skips a blank cast label and falls back when there is nobody', () => {
    const shotId = base().shots[0].id
    const withOne = addActor(base(), shotId, 'c1', 'a1')
    expect(suggestedCartoonTitle(withOne, [''])).toBe(UNTITLED_CARTOON)
    expect(suggestedCartoonTitle(base(), [])).toBe(UNTITLED_CARTOON)
  })
})

describe('leadCharacterId', () => {
  it('is null on an empty stage', () => {
    expect(leadCharacterId(base())).toBeNull()
  })

  it('picks the front-most actor in the first shot', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'back', 'a1')
    cartoon = addActor(cartoon, shotId, 'front', 'a2')
    cartoon = moveActor(cartoon, shotId, 'a2', { y: 0.99 })
    expect(leadCharacterId(cartoon)).toBe('front')
  })
})

describe('pruneCartoon', () => {
  it('removes a deleted character from every shot and frees their line', () => {
    let cartoon = base()
    const first = cartoon.shots[0].id
    cartoon = addActor(cartoon, first, 'gone', 'a1')
    cartoon = addActor(cartoon, first, 'stays', 'a2')
    cartoon = setLine(cartoon, first, { text: 'Bye', speakerId: 'a1' })
    const second = addShot(cartoon, 0, 'paper', 'shot2').cartoon
    const withCopy = addActor(second, 'shot2', 'gone', 'a3')

    const pruned = pruneCartoon(withCopy, ['stays'])
    expect(pruned.shots[0].actors.map((actor) => actor.characterId)).toEqual(['stays'])
    expect(pruned.shots[0].lines[0].speakerId).toBeNull()
    expect(pruned.shots[1].actors).toHaveLength(0)
  })

  it('returns the same object when nothing changed', () => {
    const cartoon = base()
    expect(pruneCartoon(cartoon, ['anyone'])).toBe(cartoon)
  })
})

describe('readCartoon', () => {
  it('reads a well-formed cartoon back unchanged', () => {
    const shotId = base().shots[0].id
    let cartoon = addActor(base(), shotId, 'c1', 'a1')
    cartoon = setLine(cartoon, shotId, { text: 'Hey', speakerId: 'a1' })
    expect(readCartoon(JSON.parse(JSON.stringify(cartoon)))).toEqual(cartoon)
  })

  it('rejects things that are not cartoons', () => {
    expect(readCartoon(null)).toBeNull()
    expect(readCartoon('nope')).toBeNull()
    expect(readCartoon({ title: 'no id' })).toBeNull()
  })

  it('skips a damaged shot instead of failing the cartoon', () => {
    const cartoon = base()
    const payload = {
      id: 'cart1',
      title: 'Mixed',
      shots: [cartoon.shots[0], { broken: true }, null],
    }
    const read = readCartoon(payload)
    expect(read?.shots).toHaveLength(1)
  })

  it('gives a cartoon with no readable shots one empty shot', () => {
    const read = readCartoon({ id: 'cart1', title: 'Empty', shots: [{ broken: true }] })
    expect(read?.shots).toHaveLength(1)
    expect(read?.shots[0].actors).toEqual([])
  })

  it('repairs bad numbers and unknown backgrounds', () => {
    const read = readCartoon({
      id: 'cart1',
      title: 'Wonky',
      shots: [
        {
          id: 's1',
          background: 'lava',
          holdMs: 1,
          actors: [{ id: 'a1', characterId: 'c1', x: 9, y: -1, scale: 20, motion: 'moonwalk' }],
          lines: [{ id: 'l1', speakerId: 'ghost', text: 'boo' }],
        },
      ],
    })
    const shot = read!.shots[0]
    expect(shot.background).toBe('paper')
    expect(shot.holdMs).toBe(MIN_HOLD_MS)
    const actor = shot.actors[0]
    expect(actor.x).toBe(1)
    expect(actor.scale).toBe(1)
    // Repaired so she still stands inside the frame.
    expect(actor.y).toBe(minActorY(1))
    expect(shot.lines[0].speakerId).toBeNull()
  })
})

describe('legacySceneToCartoon', () => {
  it('turns a one-shot scene into a one-shot cartoon', () => {
    const scene = { ...newScene(50), title: 'Old cartoon', words: 'Hi there', speakerId: 'a1' }
    scene.actors = [
      {
        id: 'a1',
        characterId: 'c1',
        x: 0.3,
        y: 0.9,
        scale: 0.6,
        motion: 'walk',
        hasBones: true,
        facing: 1,
      },
    ]
    scene.background = 'night'

    const cartoon = legacySceneToCartoon(scene)
    expect(cartoon?.id).toBe(scene.id)
    expect(cartoon?.title).toBe('Old cartoon')
    expect(cartoon?.shots).toHaveLength(1)
    expect(cartoon?.shots[0].background).toBe('night')
    expect(cartoon?.shots[0].actors[0]).toMatchObject({ characterId: 'c1', motion: 'walk' })
    expect(cartoon?.shots[0].lines[0]).toMatchObject({ text: 'Hi there', speakerId: 'a1' })
    expect(cartoon?.createdAt).toBe(50)
  })

  it('leaves a silent scene with no line, not an empty bubble', () => {
    const cartoon = legacySceneToCartoon(newScene(1))
    expect(cartoon?.shots[0].lines).toEqual([])
  })

  it('drops a speaker who is not on stage', () => {
    const scene = { ...newScene(1), words: 'Who said that?', speakerId: 'missing' }
    expect(legacySceneToCartoon(scene)?.shots[0].lines[0].speakerId).toBeNull()
  })

  it('rejects a record that cannot be a scene', () => {
    expect(legacySceneToCartoon({ broken: true })).toBeNull()
    expect(legacySceneToCartoon(undefined)).toBeNull()
  })
})

describe('things and places', () => {
  /** A cartoon with one scene holding one person and one thing. */
  const withProp = () => {
    const blank = newCartoon()
    const first = addActor(blank, blank.shots[0].id, 'c1')
    return addActor(first, first.shots[0].id, 'tree', undefined, undefined, 'prop')
  }

  it('marks a prop as a prop and keeps the old records as characters', () => {
    const cartoon = withProp()
    const [person, prop] = cartoon.shots[0].actors
    expect(person.kind).toBeUndefined()
    expect(prop.kind).toBe('prop')
    expect(prop.motion).toBe(PROP_MOTION)
    expect(prop.characterId).toBe('tree')
  })

  it('treats an added person as a person unless told otherwise', () => {
    const blank = newCartoon()
    const one = addActor(blank, blank.shots[0].id, 'c1')
    expect(one.shots[0].actors[0].kind).toBeUndefined()
    expect(one.shots[0].actors[0].motion).toBe('idle')
  })

  it('reads a saved prop back as a prop', () => {
    const cartoon = readCartoon(JSON.parse(JSON.stringify(withProp())))
    expect(cartoon?.shots[0].actors[1].kind).toBe('prop')
    expect(cartoon?.shots[0].actors[0].kind).toBeUndefined()
  })

  it('takes a deleted prop off every scene and leaves people alone', () => {
    const cartoon = withProp()
    const pruned = pruneActor(cartoon, 'tree')
    expect(pruned.shots[0].actors).toHaveLength(1)
    expect(pruned.shots[0].actors[0].characterId).toBe('c1')
    // Untouched cartoons are returned as the same object, so nothing is re-saved.
    expect(pruneActor(cartoon, 'nobody')).toBe(cartoon)
  })

  it('silences a line spoken by the prop that was deleted', () => {
    const cartoon = withProp()
    const shot = cartoon.shots[0]
    const propActor = shot.actors[1]
    const said = setLine(cartoon, shot.id, { speakerId: propActor.id, text: 'I am a tree' })
    const pruned = pruneActor(said, 'tree')
    expect(pruned.shots[0].lines[0].speakerId).toBeNull()
    expect(pruned.shots[0].lines[0].text).toBe('I am a tree')
  })

  it('falls back to the named background when a drawn place is deleted', () => {
    const cartoon = withProp()
    const shot = cartoon.shots[0]
    const using = updateShot(cartoon, shot.id, { backdropId: 'forest' })
    expect(using.shots[0].backdropId).toBe('forest')

    const cleared = clearBackdrop(using, 'forest')
    expect(cleared.shots[0].backdropId).toBeUndefined()
    expect(cleared.shots[0].background).toBe(shot.background)
  })

  it('only clears the place that was deleted', () => {
    const cartoon = withProp()
    const shot = cartoon.shots[0]
    const using = updateShot(cartoon, shot.id, { backdropId: 'forest' })
    expect(clearBackdrop(using, 'moon')).toBe(using)
  })

  it('reads a saved drawn place back', () => {
    const cartoon = withProp()
    const using = updateShot(cartoon, cartoon.shots[0].id, { backdropId: 'forest' })
    expect(readCartoon(JSON.parse(JSON.stringify(using)))?.shots[0].backdropId).toBe('forest')
  })
})
