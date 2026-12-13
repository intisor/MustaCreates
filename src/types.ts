import type { Rig } from './lib/rig'

export type Character = {
  id: string
  name: string
  /**
   * A person or an animal. Both are characters on a stage, with a skeleton and
   * motions; the kind only decides how the drawing table files it. Absent means a
   * person, so every character stored before animals existed still reads right.
   */
  kind?: 'person' | 'animal'
  age: string
  powers: string
  fear: string
  notes: string
  sprite: Blob | null
  /** Skeleton fitted over the drawing, in unit space; null until she animates it. */
  rig?: Rig | null
  /** A frozen animation frame, used in stories and the PDF instead of the rest sprite. */
  pose?: Blob | null
  createdAt: number
  updatedAt: number
}

export type StoryPage = {
  id: string
  text: string
  cast: string[]
  /** Character drawn large on this page; falls back to the first in `cast`. */
  starCharacterId?: string | null
}

export type Project = {
  id: string
  title: string
  pages: StoryPage[]
  coverCharacterId: string | null
  createdAt: number
  updatedAt: number
}

/**
 * A thing she made that is not a character: a tree, a rocket, a sandwich.
 *
 * Props are the second half of the same idea. A character is drawn once and used
 * everywhere, so a prop is too — but a prop never talks or walks, it just sits in a
 * scene where she puts it. `sprite` is the cut-out drawing, exactly like a character's.
 */
export type Prop = {
  id: string
  name: string
  sprite: Blob | null
  createdAt: number
  updatedAt: number
}

/**
 * A backdrop she drew herself.
 *
 * One picture fills a whole scene. Stored as a plain drawing rather than a cut-out,
 * because a backdrop is meant to be a picture, not a sticker. `name` is what appears
 * on the background picker, beside Paper and Night.
 */
export type Backdrop = {
  id: string
  name: string
  /** The picture, already cropped square so it fills the stage without distortion. */
  image: Blob | null
  createdAt: number
  updatedAt: number
}
