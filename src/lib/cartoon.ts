/**
 * A cartoon, in plain numbers.
 *
 * A cartoon is a short sequence of **shots**. One shot is a background, a few
 * actors standing somewhere, one line of words and how long it holds. Playing the
 * shots in order is the cartoon.
 *
 * Like `scene.ts`, everything here is deliberately tiny: ids, fractions and motion
 * names, never pictures. The drawings live on the character, so a whole cartoon
 * costs a few kilobytes and stays quick on a phone.
 *
 * Pure module: no DOM, no canvas, so all of it is unit tested in Node.
 */

import { MOTIONS, motionByName, type MotionName } from './motions'
import { backgroundByName, type BackgroundName } from './scene'

export type Actor = {
  id: string
  characterId: string
  /**
   * What kind of thing this is. Absent means a character, so every cartoon made
   * before props existed still reads correctly.
   *
   * A prop is an actor with no lines, no motions and no bones: it stands there.
   * Keeping one table for both means a dropped tree goes behind the person in
   * front of it, exactly like she would expect.
   */
  kind?: 'character' | 'prop'
  /** Horizontal centre, 0 = left edge, 1 = right edge. */
  x: number
  /** Where the feet sit, 0 = top of the frame, 1 = the floor line. */
  y: number
  /** 1 fills a fair share of the frame. */
  scale: number
  /** Faces the other way — the cheapest way to make two actors look at each other. */
  facing: 1 | -1
  motion: MotionName
  /**
   * One of her invented moves, which replaces `motion` when set.
   *
   * Kept apart from `motion` so switching to a move and back never loses the plain
   * motion she had, and so an old cartoon still reads when the move is gone.
   */
  moveId?: string
}

export type Line = {
  id: string
  /** The actor who says it, or null for a narrator box. */
  speakerId: string | null
  text: string
}

export type Shot = {
  id: string
  /** A plain name she can recognise, like "The chase". Optional for old records. */
  name?: string
  background: BackgroundName
  /**
   * One of her own drawn backdrops, which wins over `background` when set.
   *
   * `background` stays a valid named scene underneath, so removing the backdrop
   * falls back to something real rather than a blank stage.
   */
  backdropId?: string
  actors: Actor[]
  /** Stored as a list so a second line is additive, not a migration. */
  lines: Line[]
  /** How long the shot holds before the next one, in milliseconds. */
  holdMs: number
}

export type Cartoon = {
  id: string
  title: string
  /** Never empty: the editor always keeps at least one shot. */
  shots: Shot[]
  createdAt: number
  updatedAt: number
}

/** Shorter than this and a shot flashes past; longer and it drags. */
export const MIN_HOLD_MS = 600
export const MAX_HOLD_MS = 12_000
export const DEFAULT_HOLD_MS = 2600

export const UNTITLED_CARTOON = 'My cartoon'

export function cartoonTitle(cartoon: { title: string }): string {
  return cartoon.title.trim() || UNTITLED_CARTOON
}

/** Keeps a value inside the frame. Used for every position that comes from a drag. */
export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/**
 * Nobody may be larger than the frame itself.
 *
 * Her drawn box is `0.94 * scale` tall, so a scale above ~1.06 could never be
 * placed without her head leaving the stage. 1 keeps that impossible.
 */
export const MAX_SCALE = 1
export const MIN_SCALE = 0.22

export function clampScale(value: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, value))
}

export function clampHold(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_HOLD_MS
  return Math.min(MAX_HOLD_MS, Math.max(MIN_HOLD_MS, Math.round(value)))
}

/**
 * How big a newcomer should be, given how busy the stage already is.
 *
 * A crowd is not a rack: one character fills the frame, but a dozen have to fit,
 * so each arrival is a little smaller. She can always tap Size to grow someone.
 */
export function crowdScale(already: number): number {
  return Math.min(0.52, Math.max(0.24, 0.52 - Math.max(0, already - 1) * 0.02))
}

/**
 * Rows of the stage, nearest first. Each row's `xs` run from the middle outwards,
 * so a cast of two stands together in the centre instead of hugging the left edge.
 *
 * An actor's drawn box is `0.94 * scale` tall, so a front row at 0.52 leaves a head
 * reaching y ≈ 0.46. Rows are therefore spaced ~0.19 apart, and each row back is
 * shrunk (see `ROW_SHRINK`): that is what stops a back-row face ending up hidden
 * behind the front row's head. Row two also keeps `x = 0.5` free, so a newcomer in
 * the middle never lands directly behind the middle of the front row.
 */
export const CROWD_ROWS: { y: number; xs: number[] }[] = [
  { y: 0.95, xs: [0.5, 0.28, 0.72, 0.14, 0.86] },
  { y: 0.76, xs: [0.39, 0.61, 0.17, 0.83, 0.5] },
  { y: 0.57, xs: [0.5, 0.26, 0.74, 0.12, 0.88] },
  { y: 0.38, xs: [0.39, 0.61, 0.17, 0.83, 0.5] },
]

/** Each row further back is drawn a little smaller, which reads as depth. */
export const ROW_SHRINK = 0.1

/**
 * Where a new actor goes when there is no finger to place under.
 *
 * The stage fills row by row from the front, which is how a group photo works:
 * five in front, five behind, and so on. Past the last row the same spots are reused
 * with a small sideways nudge, so even a cast of forty never lands exactly on top of
 * somebody. The result is always clamped to the stage.
 */
export function nextSpot(actors: Actor[]): { x: number; y: number; scale: number } {
  const index = actors.length
  const rowIndex = Math.floor(index / 5) % CROWD_ROWS.length
  // Depth: the further back, the smaller. Without this a back head sits exactly
  // where the front row's head is and gets painted over.
  const scale = Math.max(
    MIN_SCALE,
    Math.round(crowdScale(index) * (1 - ROW_SHRINK * rowIndex) * 1000) / 1000,
  )
  const capacity = CROWD_ROWS.reduce((total, row) => total + row.xs.length, 0)
  const row = CROWD_ROWS[rowIndex]
  const xs = row.xs
  const x = xs[index % xs.length]
  // Beyond the seats, alternate the nudge so the crowd thickens instead of stacking.
  const nudge = index >= capacity ? (index % 2 === 0 ? 0.025 : -0.025) : 0
  return {
    x: clamp01(x + nudge),
    y: clamp01(row.y + (index >= capacity ? (index % 3 === 0 ? 0.02 : 0) : 0)),
    scale,
  }
}

export function newLine(text = '', speakerId: string | null = null, id = crypto.randomUUID()): Line {
  return { id, speakerId, text }
}

export function newShot(now = 0, id = crypto.randomUUID()): Shot {
  // `now` only exists so tests can freeze time; it is not stored on the shot.
  void now
  return {
    id,
    background: 'paper',
    actors: [],
    lines: [],
    holdMs: DEFAULT_HOLD_MS,
  }
}

/**
 * A cartoon that already has something happening in it.
 *
 * An empty stage is the real reason a first cartoon stalls: she has a character,
 * a background and thirteen motions, and no idea which to pick. Each starter is one
 * tap and gives her a finished-looking scene she can then change.
 *
 * `cast` is the character ids to use, in order. Missing or extra ids are tolerated:
 * a starter with no one to fill it still returns a valid, one-shot cartoon.
 */
/**
 * A scene she built and kept, ready to put in any cartoon.
 *
 * The drawable part of a shot: place, cast, where they stand, what they do, and the
 * words. It holds character *ids*, so a saved scene never copies a drawing — change
 * the drawing and every scene using it changes too.
 *
 * A saved scene that names someone she has since deleted is fine: `applyScene` skips
 * that actor rather than leaving a hole.
 */
export type SavedScene = {
  id: string
  name: string
  background: BackgroundName
  backdropId?: string
  actors: Actor[]
  lines: Line[]
  createdAt: number
}

/** How many actors a saved scene can carry: the same crowd the stage allows. */
export const MAX_SAVED_ACTORS = 8
/** A saved scene keeps a few words per actor, not a whole script. */
export const MAX_SAVED_LINES = 6

/** Reads a saved scene tolerantly, then hands back only what still makes sense. */
export function readSavedScene(source: unknown): SavedScene | null {
  if (!source || typeof source !== 'object') return null
  const raw = source as Partial<SavedScene>
  if (typeof raw.id !== 'string') return null
  const shot = readShot(raw)
  if (!shot) return null
  return {
    id: raw.id,
    name: typeof raw.name === 'string' && raw.name.trim() ? raw.name : 'A scene',
    background: shot.background,
    ...(shot.backdropId ? { backdropId: shot.backdropId } : {}),
    actors: shot.actors.slice(0, MAX_SAVED_ACTORS),
    lines: shot.lines.slice(0, MAX_SAVED_LINES),
    createdAt: Number(raw.createdAt) || Date.now(),
  }
}

/**
 * Turns one of her shots into something she can keep.
 *
 * The ids of the actors are dropped and rebuilt, because a copied scene must be its
 * own scene: the same drawing in two cartoons, with two different places to stand.
 */
export function sceneFromShot(shot: Shot, name: string): SavedScene {
  const kept = shot.actors.slice(0, MAX_SAVED_ACTORS)
  const moved = new Map(kept.map((actor) => [actor.id, crypto.randomUUID()]))
  return {
    id: crypto.randomUUID(),
    name: name.trim() || shotName(shot.name),
    background: shot.background,
    ...(shot.backdropId ? { backdropId: shot.backdropId } : {}),
    actors: kept.map((actor) => ({ ...actor, id: moved.get(actor.id)! })),
    // The words follow their speaker into the kept copy, or they would point at an
    // actor that no longer exists and silently become a narrator box.
    lines: shot.lines.slice(0, MAX_SAVED_LINES).map((line) => ({
      ...line,
      speakerId: line.speakerId ? moved.get(line.speakerId) ?? null : null,
    })),
    createdAt: Date.now(),
  }
}

/**
 * Drops a saved scene into a cartoon's current scene.
 *
 * It *replaces* the stage rather than adding to it, because "use this scene" should
 * give her the scene she saved, not a piled-up mess. Her own scene name is kept, so
 * the timeline still says what this moment is in *this* cartoon.
 */
export function applyScene(cartoon: Cartoon, shotId: string, scene: SavedScene): Cartoon {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return cartoon
  const cast = scene.actors.slice(0, MAX_SAVED_ACTORS).map((actor) => ({
    ...actor,
    id: crypto.randomUUID(),
  }))
  // A saved scene's speaker pointers point at the saved actors, which have new ids.
  // Re-link by position so "who says this" survives the copy.
  const moved = new Map(scene.actors.map((actor, index) => [actor.id, cast[index]?.id]))
  const lines = scene.lines
    .slice(0, MAX_SAVED_LINES)
    .map((line) => ({
      ...line,
      id: crypto.randomUUID(),
      speakerId: line.speakerId ? moved.get(line.speakerId) ?? null : null,
    }))
  return updateShot(cartoon, shotId, {
    background: scene.background,
    backdropId: scene.backdropId,
    actors: cast,
    lines,
  })
}

export const STARTERS = [
  { name: 'dance', label: 'Dance party', blurb: 'Everyone dances.' },
  { name: 'chase', label: 'The chase', blurb: 'One runs, one follows.' },
  { name: 'bedtime', label: 'Bedtime', blurb: 'A quiet night, one last word.' },
  { name: 'meet', label: 'Hello!', blurb: 'Two friends spot each other.' },
] as const

export type StarterName = (typeof STARTERS)[number]['name']

type StarterActor = { x: number; y: number; motion: MotionName; facing?: 1 | -1 }

const STARTER_SHOTS: Record<
  StarterName,
  { background: BackgroundName; actors: StarterActor[]; text: string }
> = {
  dance: {
    background: 'grass',
    actors: [
      { x: 0.34, y: 0.86, motion: 'dance' },
      { x: 0.66, y: 0.88, motion: 'dance', facing: -1 },
    ],
    text: 'Everybody dance!',
  },
  chase: {
    background: 'sea',
    actors: [
      { x: 0.3, y: 0.84, motion: 'run' },
      { x: 0.72, y: 0.9, motion: 'walk', facing: -1 },
    ],
    text: 'Wait for me!',
  },
  bedtime: {
    background: 'night',
    actors: [{ x: 0.5, y: 0.9, motion: 'idle' }],
    text: 'Goodnight, moon.',
  },
  meet: {
    background: 'sky',
    actors: [
      { x: 0.3, y: 0.88, motion: 'wave' },
      { x: 0.7, y: 0.88, motion: 'idle', facing: -1 },
    ],
    text: 'Hello!',
  },
}

export function starterShots(name: StarterName, cast: string[], id: string = crypto.randomUUID()): Shot[] {
  const plan = STARTER_SHOTS[name]
  const actors: Actor[] = plan.actors
    .map((spot, index) => ({ spot, characterId: cast[index] }))
    .filter((entry): entry is { spot: StarterActor; characterId: string } => Boolean(entry.characterId))
    .map(({ spot, characterId }) => {
      const scale = crowdScale(0)
      const placed = clampDropSpot(spot.x, spot.y, scale)
      return {
        id: crypto.randomUUID(),
        characterId,
        x: placed.x,
        y: placed.y,
        scale,
        facing: spot.facing ?? 1,
        motion: spot.motion,
      }
    })
  const background = plan.background
  const line: Line[] = actors.length > 0 ? [{ id: crypto.randomUUID(), speakerId: actors[0].id, text: plan.text }] : []
  const label = STARTERS.find((item) => item.name === name)?.label
  return [{ ...newShot(), id, name: label, background, actors, lines: line }]
}

/** A blank cartoon with an empty stage, used by tests and by a first run with no cast. */
export function newCartoon(now = Date.now(), id = crypto.randomUUID()): Cartoon {
  return {
    id,
    title: '',
    shots: [newShot(now)],
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * A new cartoon that is already alive.
 *
 * This is what "New cartoon" uses when there is a cast. With nobody to cast, it
 * falls back to a blank stage — never a starter with invisible actors.
 */
export function starterCartoon(
  starter: StarterName,
  cast: string[],
  now = Date.now(),
  id = crypto.randomUUID(),
): Cartoon {
  if (cast.length === 0) return newCartoon(now, id)
  return { ...newCartoon(now, id), shots: starterShots(starter, cast) }
}

/** A cartoon always has somewhere to stand, so pickers and stages never see an empty list. */
export function ensureShots(cartoon: Cartoon): Cartoon {
  if (cartoon.shots.length > 0) return cartoon
  return { ...cartoon, shots: [newShot(), ...cartoon.shots] }
}

export function shotAt(cartoon: Cartoon, index: number): Shot {
  return cartoon.shots[Math.min(cartoon.shots.length - 1, Math.max(0, index))] ?? newShot()
}

export function indexOfShot(cartoon: Cartoon, shotId: string): number {
  return cartoon.shots.findIndex((shot) => shot.id === shotId)
}

/* ------------------------------------------------------------------ */
/* Shot edits                                                          */
/* ------------------------------------------------------------------ */

export function updateShot(cartoon: Cartoon, shotId: string, patch: Partial<Shot>): Cartoon {
  return {
    ...cartoon,
    shots: cartoon.shots.map((shot) => (shot.id === shotId ? { ...shot, ...patch } : shot)),
    updatedAt: Date.now(),
  }
}

/** How tall an actor is drawn, as a fraction of the stage. Mirrors `actorBox`. */
export const ACTOR_BOX_HEIGHT = 0.94

/**
 * The highest (smallest) `y` an actor of this scale may stand at, so her head stays
 * on the stage.
 *
 * `y` is where her feet are, and she is drawn `0.94 * scale` above that. Clamping
 * `y` to a constant ignored scale: at 0.52 the old floor of 0.2 left her head at
 * y = -0.29, off the top of the frame and hidden behind the bubbles.
 */
/** Props do not walk, talk or breathe: they are furniture for a scene. */
export const PROP_MOTION: MotionName = 'idle'

export function minActorY(scale: number): number {
  return clamp01(ACTOR_BOX_HEIGHT * clampScale(scale))
}

/** Where a dropped actor may stand: x inside the frame, y low enough to keep her head. */
export function clampDropSpot(
  x: number,
  y: number,
  scale: number,
): { x: number; y: number } {
  return {
    x: clamp01(x),
    y: Math.min(1, Math.max(minActorY(scale), y)),
  }
}

/**
 * Adds an actor for a character.
 *
 * `at` is where a finger dropped her. Without it she lands in the next free spot,
 * which is what "Add someone" does. Dropping is clamped through `clampDropSpot`, so
 * she can never be parked half off the stage, and never with her head cut off by the
 * top edge.
 */
export function addActor(
  cartoon: Cartoon,
  shotId: string,
  characterId: string,
  id = crypto.randomUUID(),
  at?: { x: number; y: number; scale?: number },
  kind: 'character' | 'prop' = 'character',
): Cartoon {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return cartoon
  const fallback = nextSpot(shot.actors)
  const scale = at?.scale === undefined ? fallback.scale : clampScale(at.scale)
  const spot = at ? clampDropSpot(at.x, at.y, scale) : { x: fallback.x, y: fallback.y }
  const actor: Actor = {
    id,
    ...(kind === 'prop' ? { kind } : {}),
    characterId,
    x: spot.x,
    y: spot.y,
    scale,
    facing: 1,
    // Motions are chosen by the renderer at paint time; `idle` is the safe default.
    motion: PROP_MOTION,
  }
  return updateShot(cartoon, shotId, { actors: [...shot.actors, actor] })
}

/**
 * Moves an actor to another shot, keeping her place on the stage.
 *
 * Dragging a character from one shot's filmstrip thumbnail to another is a natural
 * thing to try, so the model supports it rather than making her add a copy.
 */
export function moveActorToShot(
  cartoon: Cartoon,
  fromShotId: string,
  actorId: string,
  toShotId: string,
): Cartoon {
  if (fromShotId === toShotId) return cartoon
  const from = cartoon.shots.find((shot) => shot.id === fromShotId)
  const to = cartoon.shots.find((shot) => shot.id === toShotId)
  if (!from || !to) return cartoon
  const actor = from.actors.find((item) => item.id === actorId)
  if (!actor) return cartoon

  return {
    ...cartoon,
    shots: cartoon.shots.map((shot) => {
      if (shot.id === fromShotId) {
        return {
          ...shot,
          actors: shot.actors.filter((item) => item.id !== actorId),
          lines: shot.lines.map((line) =>
            line.speakerId === actorId ? { ...line, speakerId: null } : line,
          ),
        }
      }
      if (shot.id === toShotId) {
        // She keeps her size, but takes a free spot: arriving in somebody's arms
        // would look like a bug, not a scene change.
        const spot = nextSpot(shot.actors)
        return {
          ...shot,
          actors: [...shot.actors, { ...actor, x: spot.x, y: spot.y, scale: spot.scale }],
        }
      }
      return shot
    }),
    updatedAt: Date.now(),
  }
}

/** Makes everybody in the shot repeat one action. The crowd's favourite button. */
export function setAllMotions(cartoon: Cartoon, shotId: string, motion: MotionName): Cartoon {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return cartoon
  return updateShot(cartoon, shotId, {
    actors: shot.actors.map((actor) => ({ ...actor, motion })),
  })
}

export function moveActor(
  cartoon: Cartoon,
  shotId: string,
  actorId: string,
  patch: Partial<Actor>,
): Cartoon {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return cartoon
  return updateShot(cartoon, shotId, {
    actors: shot.actors.map((actor) => {
      if (actor.id !== actorId) return actor
      const scale = patch.scale === undefined ? actor.scale : clampScale(patch.scale)
      const y = patch.y === undefined ? actor.y : patch.y
      // Growing someone must not push her head off the top. Only re-seat her when
      // the size actually changed: a deliberate drag upward is hers to keep, even
      // if it tucks her head behind a bubble.
      const reseat = patch.scale !== undefined && patch.scale !== actor.scale
      return {
        ...actor,
        ...patch,
        x: patch.x === undefined ? actor.x : clamp01(patch.x),
        y: reseat ? Math.max(minActorY(scale), clamp01(y)) : clamp01(y),
        scale,
      }
    }),
  })
}

/**
 * Changes what one actor is doing, by name rather than by patch.
 *
 * `moveActor` merges a patch, which cannot remove a field: passing `moveId: undefined`
 * leaves the old value in place. This version sets the two fields explicitly, so
 * picking a plain motion really does drop the move, and picking a move really does
 * take over. They stay separate fields so switching back finds the old motion intact.
 */
export function setActorMotion(
  cartoon: Cartoon,
  shotId: string,
  actorId: string,
  acting: { motion?: MotionName; moveId?: string | null },
): Cartoon {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return cartoon
  return updateShot(cartoon, shotId, {
    actors: shot.actors.map((actor) => {
      if (actor.id !== actorId) return actor
      const motion =
        acting.motion && MOTIONS.some((item) => item.name === acting.motion)
          ? acting.motion
          : actor.motion
      const { moveId: _old, ...rest } = actor
      return {
        ...rest,
        motion,
        ...(acting.moveId ? { moveId: acting.moveId } : {}),
      }
    }),
  })
}

export function removeActor(cartoon: Cartoon, shotId: string, actorId: string): Cartoon {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return cartoon
  return updateShot(cartoon, shotId, {
    actors: shot.actors.filter((actor) => actor.id !== actorId),
    // A removed actor must not keep talking from nowhere.
    lines: shot.lines.map((line) =>
      line.speakerId === actorId ? { ...line, speakerId: null } : line,
    ),
  })
}

/* ------------------------------------------------------------------ */
/* Lines                                                               */
/* ------------------------------------------------------------------ */

/**
 * Bubbles that actually have something to say, in order.
 *
 * A line with no words is not a bubble — it is usually a box she cleared and will
 * fill in later. Keeping it out of rendering means the stage never shows an empty
 * balloon.
 */
export function speakingLines(shot: Shot): Line[] {
  return shot.lines.filter((line) => line.text.trim() !== '')
}

/** The first line, for the one-line editor and the filmstrip's speech mark. */
export function mainLine(shot: Shot): Line | null {
  return shot.lines[0] ?? null
}

export function lineText(shot: Shot): string {
  return mainLine(shot)?.text.trim() ?? ''
}

/** Reads the words without the speaker, so an empty bubble is never a bubble. */
export function shotWords(shot: Shot): string {
  return shot.lines
    .map((line) => line.text.trim())
    .filter(Boolean)
    .join('\n')
}

export function setLine(
  cartoon: Cartoon,
  shotId: string,
  patch: Partial<Pick<Line, 'text' | 'speakerId'>>,
): Cartoon {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return cartoon
  const existing = shot.lines[0]
  const next: Line = existing
    ? { ...existing, ...patch }
    : newLine(patch.text ?? '', patch.speakerId ?? null)
  // Keep it a list of one for now, so the shape is ready before the UI is.
  const lines = [next, ...shot.lines.slice(1)].filter(
    (line) => line.text.trim() !== '' || line.speakerId !== null,
  )
  return updateShot(cartoon, shotId, { lines })
}

/** Picks who says the words. Tapping the same actor twice clears the bubble. */
export function toggleSpeaker(cartoon: Cartoon, shotId: string, actorId: string): Cartoon {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return cartoon
  const current = shot.lines[0]?.speakerId ?? null
  return setLine(cartoon, shotId, { speakerId: current === actorId ? null : actorId })
}

/** Adds another bubble, and says who is talking in it. */
export function addLine(
  cartoon: Cartoon,
  shotId: string,
  speakerId: string | null,
  text = '',
  id = crypto.randomUUID(),
): Cartoon {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return cartoon
  return updateShot(cartoon, shotId, {
    lines: [...shot.lines, newLine(text, speakerId, id)],
  })
}

/**
 * Edits one bubble.
 *
 * A bubble with neither words nor a speaker is dropped, so an abandoned "+" does
 * not clutter the shot.
 */
export function updateLine(
  cartoon: Cartoon,
  shotId: string,
  lineId: string,
  patch: Partial<Pick<Line, 'text' | 'speakerId'>>,
): Cartoon {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return cartoon
  const touched = shot.lines.some((line) => line.id === lineId && patch.text !== undefined)
  const lines = shot.lines
    .map((line) => (line.id === lineId ? { ...line, ...patch } : line))
    .filter((line) => line.text.trim() !== '' || line.speakerId !== null)
  return updateShot(cartoon, shotId, {
    lines,
    // Typing the first words of an empty bubble should not also count as selecting
    // it; the caller decides that, but the shot's timestamp should still move.
    ...(touched ? {} : {}),
  })
}

export function removeLine(cartoon: Cartoon, shotId: string, lineId: string): Cartoon {
  const shot = cartoon.shots.find((item) => item.id === shotId)
  if (!shot) return cartoon
  return updateShot(cartoon, shotId, {
    lines: shot.lines.filter((line) => line.id !== lineId),
  })
}

/* ------------------------------------------------------------------ */
/* Shots                                                               */
/* ------------------------------------------------------------------ */

/** Adds an empty shot after `afterIndex`, and returns where it landed. */
export function addShot(
  cartoon: Cartoon,
  afterIndex: number,
  background: BackgroundName = 'paper',
  id = crypto.randomUUID(),
): { cartoon: Cartoon; index: number } {
  const index = Math.min(cartoon.shots.length, Math.max(0, afterIndex + 1))
  // Named for the slot it lands in, so inserting in the middle never leaves a
  // "Scene 12" in a ten-scene cartoon.
  const shot = { ...newShot(), id, name: `Scene ${index + 1}`, background }
  const shots = [...cartoon.shots]
  shots.splice(index, 0, shot)
  return { cartoon: { ...cartoon, shots, updatedAt: Date.now() }, index }
}

/**
 * The usual way a sequence grows: somewhere new happens.
 * The copy keeps the cast and background, and clears the words, because a
 * repeated line reads like a bug to a child.
 */
export function duplicateShot(
  cartoon: Cartoon,
  shotId: string,
  id = crypto.randomUUID(),
): { cartoon: Cartoon; index: number } {
  const at = indexOfShot(cartoon, shotId)
  if (at === -1) return { cartoon, index: 0 }
  const source = cartoon.shots[at]
  const copy: Shot = {
    ...source,
    id,
    name: `${shotName(source.name)} copy`,
    actors: source.actors.map((actor) => ({ ...actor, id: crypto.randomUUID() })),
    lines: [],
  }
  const shots = [...cartoon.shots]
  shots.splice(at + 1, 0, copy)
  return { cartoon: { ...cartoon, shots, updatedAt: Date.now() }, index: at + 1 }
}

export function moveShot(cartoon: Cartoon, shotId: string, direction: -1 | 1): Cartoon {
  const at = indexOfShot(cartoon, shotId)
  const to = at + direction
  if (at === -1 || to < 0 || to >= cartoon.shots.length) return cartoon
  const shots = [...cartoon.shots]
  const [moved] = shots.splice(at, 1)
  shots.splice(to, 0, moved)
  return { ...cartoon, shots, updatedAt: Date.now() }
}

export function removeShot(cartoon: Cartoon, shotId: string): Cartoon {
  if (cartoon.shots.length <= 1) return cartoon
  const shots = cartoon.shots.filter((shot) => shot.id !== shotId)
  return ensureShots({ ...cartoon, shots, updatedAt: Date.now() })
}

/** Length of one shot on screen, in ms. */
export function shotDuration(shot: Shot): number {
  return clampHold(shot.holdMs)
}

export function cartoonDuration(cartoon: Cartoon): number {
  return cartoon.shots.reduce((total, shot) => total + shotDuration(shot), 0)
}

/** Which shot is showing at `timeMs` into the cartoon. */
export function shotAtTime(cartoon: Cartoon, timeMs: number): { shot: Shot; index: number; into: number } {
  let cursor = 0
  for (const [index, shot] of cartoon.shots.entries()) {
    const length = shotDuration(shot)
    if (timeMs < cursor + length) return { shot, index, into: Math.max(0, timeMs - cursor) }
    cursor += length
  }
  const index = Math.max(0, cartoon.shots.length - 1)
  return { shot: cartoon.shots[index] ?? newShot(), index, into: 0 }
}

/** Drops actors whose character was deleted, from every shot. */
/** Takes one actor off every shot: used when a character or a prop is deleted. */
export function pruneActor(cartoon: Cartoon, actorOrCharacterId: string): Cartoon {
  let changed = false
  const shots = cartoon.shots.map((shot) => {
    const actors = shot.actors.filter(
      (actor) => actor.id !== actorOrCharacterId && actor.characterId !== actorOrCharacterId,
    )
    if (actors.length === shot.actors.length) return shot
    changed = true
    const ids = new Set(actors.map((actor) => actor.id))
    return {
      ...shot,
      actors,
      lines: shot.lines.map((line) =>
        line.speakerId && !ids.has(line.speakerId) ? { ...line, speakerId: null } : line,
      ),
    }
  })
  return changed ? { ...cartoon, shots, updatedAt: Date.now() } : cartoon
}

/** Falls back to the named background when a drawn place is deleted. */
export function clearBackdrop(cartoon: Cartoon, backdropId: string): Cartoon {
  let changed = false
  const shots = cartoon.shots.map((shot) => {
    if (shot.backdropId !== backdropId) return shot
    changed = true
    const { backdropId: _gone, ...rest } = shot
    return rest
  })
  return changed ? { ...cartoon, shots, updatedAt: Date.now() } : cartoon
}

export function pruneCartoon(cartoon: Cartoon, characterIds: string[]): Cartoon {
  const alive = new Set(characterIds)
  let changed = false
  const shots = cartoon.shots.map((shot) => {
    const actors = shot.actors.filter((actor) => alive.has(actor.characterId))
    if (actors.length === shot.actors.length) return shot
    changed = true
    const ids = new Set(actors.map((actor) => actor.id))
    return {
      ...shot,
      actors,
      lines: shot.lines.map((line) =>
        line.speakerId && !ids.has(line.speakerId) ? { ...line, speakerId: null } : line,
      ),
    }
  })
  return changed ? { ...cartoon, shots, updatedAt: Date.now() } : cartoon
}

/**
 * A name for a cartoon she never titled.
 *
 * Characters get a friendly name the moment they are drawn, but cartoons sat at
 * "My cartoon" until she typed one, which made a shelf of good work all look
 * anonymous. This borrows the same idea: say who is in it and where it happens.
 *
 * Only for showing. The stored title stays empty until she types one, so editing
 * the title still starts from a clean box and her own words are never overwritten.
 */
/** How a background reads in a title: "at night", "in space", "in the meadow". */
function placePhrase(name: unknown): string {
  const background = backgroundByName(name)
  // Blank paper is the default stage, not a setting worth naming.
  if (background.name === 'paper') return ''
  if (background.name === 'night') return 'at night'
  if (background.name === 'space') return 'in space'
  return `in the ${background.label.toLowerCase()}`
}

export function suggestedCartoonTitle(cartoon: Cartoon, names: string[]): string {
  const typed = cartoon.title.trim()
  if (typed) return typed
  const shot = cartoon.shots[0]
  // `names` is the displayed cast label, so a blank character still reads as Luna.
  const lead = shot?.actors.map((_actor, index) => (names[index] ?? '').trim()).find(Boolean) ?? ''
  const place = shot ? placePhrase(shot.background) : ''
  if (lead && place) return `${lead} ${place}`
  if (lead) return `${lead}'s cartoon`
  if (place) return `A cartoon ${place}`
  return UNTITLED_CARTOON
}

/**
 * A plain name for a scene, so a ten-year-old reads "Dance party" rather than
 * "Shot 3". The number still appears on the card: it is how she counts.
 */
export function shotName(name: string | null | undefined, index = -1): string {
  const typed = (name ?? '').trim()
  if (typed) return typed
  // With its place in the sequence, an unnamed scene reads "Scene 1" beside
  // "Scene 2", never "New scene" — a blank card, not a name.
  return index >= 0 ? `Scene ${index + 1}` : 'New scene'
}

/** The drawing that best previews a cartoon: shot one, front-most actor. */
export function leadCharacterId(cartoon: Cartoon): string | null {
  const shot = cartoon.shots[0]
  if (!shot || shot.actors.length === 0) return null
  const front = [...shot.actors].sort((a, b) => a.y - b.y)
  return front[front.length - 1]?.characterId ?? null
}

/* ------------------------------------------------------------------ */
/* Reading                                                             */
/* ------------------------------------------------------------------ */

const MOTION_NAMES = new Set<string>([
  'idle',
  'walk',
  'run',
  'jump',
  'dance',
  'wave',
  'spin',
  'bob',
  'float',
  'sway',
  'shiver',
  'pop',
  'grow',
])

function readMotion(name: unknown): MotionName {
  const value = typeof name === 'string' ? name : ''
  // `motionByName` knows every legal name and falls back to a whole-image motion.
  return MOTION_NAMES.has(value) ? (value as MotionName) : motionByName(value as MotionName).name
}

function readActor(value: unknown): Actor | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Record<string, unknown>
  if (typeof source.id !== 'string' || typeof source.characterId !== 'string') return null
  const scale = Number.isFinite(source.scale) ? clampScale(Number(source.scale)) : 0.52
  return {
    id: source.id,
    ...(source.kind === 'prop' ? { kind: 'prop' as const } : {}),
    ...(typeof source.moveId === 'string' ? { moveId: source.moveId } : {}),
    characterId: source.characterId,
    x: Number.isFinite(source.x) ? clamp01(Number(source.x)) : 0.5,
    // A record saved before the drop clamp existed may hold her head off-stage;
    // re-seat her so an old cartoon opens with everybody visible.
    y: Math.min(
      1,
      Math.max(
        minActorY(scale),
        Number.isFinite(source.y) ? clamp01(Number(source.y)) : 0.94,
      ),
    ),
    scale,
    facing: source.facing === -1 ? -1 : 1,
    motion: readMotion(source.motion),
  }
}

function readLine(value: unknown): Line | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Record<string, unknown>
  if (typeof source.id !== 'string') return null
  return {
    id: source.id,
    speakerId: typeof source.speakerId === 'string' ? source.speakerId : null,
    text: typeof source.text === 'string' ? source.text : '',
  }
}

export function readShot(value: unknown): Shot | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Record<string, unknown>
  if (typeof source.id !== 'string') return null

  const actors: Actor[] = Array.isArray(source.actors)
    ? (source.actors as unknown[])
        .map((item) => readActor(item))
        .filter((actor): actor is Actor => actor !== null)
    : []

  const lines: Line[] = Array.isArray(source.lines)
    ? (source.lines as unknown[])
        .map((item) => readLine(item))
        .filter((line): line is Line => line !== null)
    : []

  const ids = new Set(actors.map((actor) => actor.id))

  return {
    id: source.id,
    // Old shots have no name; the card falls back to "New scene".
    ...(typeof source.name === 'string' ? { name: source.name } : {}),
    ...(typeof source.backdropId === 'string' ? { backdropId: source.backdropId } : {}),
    background: backgroundByName(source.background).name,
    actors,
    // A line whose speaker was deleted becomes a narrator box, not a dangling id.
    lines: lines.map((line) =>
      line.speakerId && !ids.has(line.speakerId) ? { ...line, speakerId: null } : line,
    ),
    holdMs: clampHold(Number(source.holdMs)),
  }
}

/**
 * Reads a stored cartoon defensively.
 *
 * Storage can hold an older or damaged object; a bad shot is skipped rather than
 * thrown, and a cartoon with nothing readable becomes one empty shot, so one bad
 * record cannot break the whole gallery.
 */
export function readCartoon(value: unknown): Cartoon | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Record<string, unknown>
  if (typeof source.id !== 'string') return null

  const shots: Shot[] = Array.isArray(source.shots)
    ? (source.shots as unknown[])
        .map((item) => readShot(item))
        .filter((shot): shot is Shot => shot !== null)
    : []

  return {
    id: source.id,
    title: typeof source.title === 'string' ? source.title : '',
    shots: shots.length > 0 ? shots : [newShot()],
    createdAt: Number(source.createdAt) || 0,
    updatedAt: Number(source.updatedAt) || 0,
  }
}

/**
 * Turns the old one-shot scene into a cartoon, for the v3 storage upgrade and for
 * restoring version 2 backups.
 *
 * The old `Scene` had a single background, a single bubble and a flat `hasBones`
 * flag on each actor. Everything except `hasBones` maps straight across; the
 * renderer reads bones from the character's own rig, so the flag is simply dropped.
 */
export function legacySceneToCartoon(value: unknown): Cartoon | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Record<string, unknown>
  if (typeof source.id !== 'string') return null

  const actors: Actor[] = Array.isArray(source.actors)
    ? (source.actors as unknown[])
        .map((item) =>
          readActor(
            item && typeof item === 'object'
              ? { ...(item as Record<string, unknown>), motion: (item as Record<string, unknown>).motion ?? 'bob' }
              : item,
          ),
        )
        .filter((actor): actor is Actor => actor !== null)
    : []

  const words = typeof source.words === 'string' ? source.words : ''
  const speakerId =
    typeof source.speakerId === 'string' && actors.some((actor) => actor.id === source.speakerId)
      ? source.speakerId
      : null

  const createdAt = Number(source.createdAt) || 0
  const shot = newShot(createdAt)
  const lines = words.trim() ? [newLine(words, speakerId, crypto.randomUUID())] : []

  return {
    id: source.id,
    title: typeof source.title === 'string' ? source.title : '',
    shots: [
      {
        ...shot,
        background: backgroundByName(source.background).name,
        actors,
        lines,
        holdMs: DEFAULT_HOLD_MS,
      },
    ],
    createdAt,
    updatedAt: Number(source.updatedAt) || 0,
  }
}
