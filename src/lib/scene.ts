/**
 * A cartoon scene, in plain numbers.
 *
 * A scene is deliberately tiny — ids, positions and motion names, no pictures. The
 * drawings live on the character, so a scene costs a few hundred bytes and stays
 * quick on a phone, and a backup of it is a handful of JSON.
 *
 * Positions are fractions of the stage (0..1), the same unit space as the rig, so
 * a scene looks the same on any screen size.
 */

import type { MotionName } from './motions'

export type Actor = {
  id: string
  characterId: string
  /** Horizontal centre, 0 = left edge, 1 = right edge. */
  x: number
  /** Where the feet sit, 0 = top of the stage, 1 = the floor line. */
  y: number
  /** 1 fills a fair share of the stage. */
  scale: number
  motion: MotionName
  /**
   * True once a real skeleton is fitted, so bone motions are safe to run. A
   * character with no rig still animates with whole-image motions.
   */
  hasBones: boolean
  /** Faces the other way — the cheapest way to make two actors look at each other. */
  facing: 1 | -1
}

export type Scene = {
  id: string
  title: string
  actors: Actor[]
  /** What the words in the bubble say. Empty means no bubble. */
  words: string
  /** Which actor is talking, if any. */
  speakerId: string | null
  background: BackgroundName
  createdAt: number
  updatedAt: number
}

export type BackgroundName = 'paper' | 'sky' | 'night' | 'grass' | 'sea' | 'space'

export type Background = {
  name: BackgroundName
  label: string
  /** A CSS gradient, so backgrounds cost nothing to store or download. */
  css: string
  /** Ink colour that stays readable on it. */
  ink: string
}

export const BACKGROUNDS: Background[] = [
  { name: 'paper', label: 'Paper', css: '#fdf8f0', ink: '#1b1726' },
  {
    name: 'sky',
    label: 'Sky',
    css: 'linear-gradient(180deg, #cfe9ff 0%, #eaf6ff 62%, #d8f0cf 100%)',
    ink: '#1b1726',
  },
  {
    name: 'night',
    label: 'Night',
    css: 'linear-gradient(180deg, #241f3d 0%, #3a3160 60%, #4b4276 100%)',
    ink: '#fff6e8',
  },
  {
    name: 'grass',
    label: 'Meadow',
    css: 'linear-gradient(180deg, #e9f7dc 0%, #cdeab4 55%, #a8d98a 100%)',
    ink: '#1b1726',
  },
  {
    name: 'sea',
    label: 'Sea',
    css: 'linear-gradient(180deg, #d9f1ff 0%, #a9dcf5 55%, #6cc3e8 100%)',
    ink: '#10222e',
  },
  {
    name: 'space',
    label: 'Space',
    css: 'radial-gradient(circle at 70% 20%, #4a3f7a 0%, #241f3d 55%, #14111f 100%)',
    ink: '#fff6e8',
  },
]

export function backgroundByName(name: unknown): Background {
  return BACKGROUNDS.find((item) => item.name === name) ?? BACKGROUNDS[0]
}

/** Motions that read well on a small stage, in the order a child would try them. */
export const SCENE_MOTIONS: { name: MotionName; label: string; needsBones: boolean }[] = [
  { name: 'idle', label: 'Stand', needsBones: true },
  { name: 'walk', label: 'Walk', needsBones: true },
  { name: 'jump', label: 'Jump', needsBones: true },
  { name: 'dance', label: 'Dance', needsBones: true },
  { name: 'wave', label: 'Wave', needsBones: true },
  { name: 'bob', label: 'Bob', needsBones: false },
  { name: 'float', label: 'Float', needsBones: false },
  { name: 'spin', label: 'Spin', needsBones: false },
]

/** Keeps a value inside the stage. Used for every position that comes from a drag. */
export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/**
 * Where a new actor goes: the middle first, then alternately left and right of
 * whoever is already there, so a cast of four never stacks in one spot.
 */
export function nextSpot(actors: Actor[]): { x: number; y: number; scale: number } {
  const slots = [0.5, 0.27, 0.73, 0.38, 0.62, 0.14, 0.86]
  const used = actors.map((actor) => actor.x)
  const free = slots.find((slot) => used.every((x) => Math.abs(x - slot) > 0.09))
  return { x: free ?? slots[used.length % slots.length], y: 0.94, scale: 0.52 }
}

/** Adds an actor for a character, in the next free spot. */
export function addActor(
  scene: Scene,
  characterId: string,
  hasBones: boolean,
  id: string,
): Scene {
  const spot = nextSpot(scene.actors)
  const actor: Actor = {
    id,
    characterId,
    x: spot.x,
    y: spot.y,
    scale: spot.scale,
    motion: hasBones ? 'idle' : 'bob',
    hasBones,
    facing: 1,
  }
  return { ...scene, actors: [...scene.actors, actor], updatedAt: Date.now() }
}

export function moveActor(scene: Scene, actorId: string, patch: Partial<Actor>): Scene {
  return {
    ...scene,
    actors: scene.actors.map((actor) =>
      actor.id === actorId
        ? {
            ...actor,
            ...patch,
            x: patch.x === undefined ? actor.x : clamp01(patch.x),
            y: patch.y === undefined ? actor.y : clamp01(patch.y),
            scale:
              patch.scale === undefined ? actor.scale : Math.min(1.15, Math.max(0.22, patch.scale)),
          }
        : actor,
    ),
    updatedAt: Date.now(),
  }
}

export function removeActor(scene: Scene, actorId: string): Scene {
  return {
    ...scene,
    actors: scene.actors.filter((actor) => actor.id !== actorId),
    // A deleted actor must not keep the bubble.
    speakerId: scene.speakerId === actorId ? null : scene.speakerId,
    updatedAt: Date.now(),
  }
}

/**
 * Picks who says the next thing.
 *
 * Tapping the same actor twice clears the bubble, so there is always a way out
 * without a menu.
 */
export function toggleSpeaker(scene: Scene, actorId: string): Scene {
  return {
    ...scene,
    speakerId: scene.speakerId === actorId ? null : actorId,
    updatedAt: Date.now(),
  }
}

/** Removes actors whose character no longer exists, so nothing dangles. */
export function pruneScene(scene: Scene, characterIds: string[]): Scene {
  const alive = new Set(characterIds)
  const actors = scene.actors.filter((actor) => alive.has(actor.characterId))
  if (actors.length === scene.actors.length) return scene
  return {
    ...scene,
    actors,
    speakerId: actors.some((actor) => actor.id === scene.speakerId) ? scene.speakerId : null,
    updatedAt: Date.now(),
  }
}

export function newScene(now = Date.now()): Scene {
  return {
    id: crypto.randomUUID(),
    title: '',
    actors: [],
    words: '',
    speakerId: null,
    background: 'paper',
    createdAt: now,
    updatedAt: now,
  }
}

/**
 * Reads a stored scene defensively.
 *
 * Storage can hold an older or damaged object; anything unreadable is replaced
 * rather than thrown, so one bad record cannot break the whole gallery.
 */
export function readScene(value: unknown): Scene | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Record<string, unknown>
  if (typeof source.id !== 'string') return null

  const actors: Actor[] = Array.isArray(source.actors)
    ? (source.actors as unknown[])
        .map((item) => readActor(item))
        .filter((actor): actor is Actor => actor !== null)
    : []

  return {
    id: source.id,
    title: typeof source.title === 'string' ? source.title : '',
    actors,
    words: typeof source.words === 'string' ? source.words : '',
    speakerId: typeof source.speakerId === 'string' ? source.speakerId : null,
    background: backgroundByName(source.background).name,
    createdAt: Number(source.createdAt) || 0,
    updatedAt: Number(source.updatedAt) || 0,
  }
}

function readActor(value: unknown): Actor | null {
  if (!value || typeof value !== 'object') return null
  const source = value as Record<string, unknown>
  if (typeof source.id !== 'string' || typeof source.characterId !== 'string') return null
  return {
    id: source.id,
    characterId: source.characterId,
    x: Number.isFinite(source.x) ? clamp01(Number(source.x)) : 0.5,
    y: Number.isFinite(source.y) ? clamp01(Number(source.y)) : 0.94,
    scale: Number.isFinite(source.scale) ? Number(source.scale) : 0.5,
    motion: (typeof source.motion === 'string' ? source.motion : 'idle') as MotionName,
    hasBones: Boolean(source.hasBones),
    facing: source.facing === -1 ? -1 : 1,
  }
}

/** The words to show, or nothing — a blank bubble is not a bubble. */
export function sceneWords(scene: Scene): string {
  return scene.words.trim()
}

/**
 * The name to show for a cartoon she never titled.
 *
 * Kept next to the scene so the gallery and the editor always agree, the same
 * way `storyTitle` keeps the shelf and the reader in step.
 */
export const UNTITLED_CARTOON = 'My cartoon'

export function sceneTitle(scene: { title: string }): string {
  return scene.title.trim() || UNTITLED_CARTOON
}
