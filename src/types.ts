import type { Rig } from './lib/rig'

export type Character = {
  id: string
  name: string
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
