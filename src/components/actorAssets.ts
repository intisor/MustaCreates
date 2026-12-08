/**
 * The laid-out drawings a cartoon needs, built once and reused.
 *
 * A scene redraws every frame at 30 fps. Cutting out the drawing and building the
 * skinning mesh on each frame would melt a phone, so each character's layout is
 * created once, keyed by character *and* rig, and shared by every actor using her.
 *
 * The saved rig is used as-is. Fitting is only a fallback for a character that has
 * no skeleton yet, and it never writes to storage — the animator owns that decision.
 */

import type { Character } from '../types'
import { DEFAULT_RIG, buildMesh, fitRig, readRig, type Rig } from '../lib/rig'
import { makeLayout, maskOfSprite, type Layout } from './stage'

export type ActorAsset = {
  layout: Layout | null
  hasBones: boolean
  /** True when the skeleton was fitted on the fly, not saved by her. */
  fitted: boolean
  /** The drawing's own pixels, used for hit-testing and selection outlines. */
  bitmap: ImageBitmap | null
}

/** The on-stage rectangle of an actor, in stage pixels. Derived, never stored. */
export type ActorRect = {
  left: number
  top: number
  width: number
  height: number
}

const keyOf = (character: Character, rig: Rig | null) =>
  `${character.id}:${rig ? 'rig:' + JSON.stringify(rig) : 'auto'}`

/** Scene meshes are cheaper than the solo animator's: 7x9 is 132 triangles. */
const SCENE_COLUMNS = 7
const SCENE_ROWS = 9

export class ActorAssets {
  private cache = new Map<string, Promise<ActorAsset>>()

  asset(character: Character, rig?: Rig | null): Promise<ActorAsset> {
    // Passing no rig means "use whatever she saved", which is the common case.
    const chosen = rig === undefined ? readRig(character.rig) : readRig(rig)
    const key = keyOf(character, chosen)
    const hit = this.cache.get(key)
    if (hit) return hit

    const pending = this.build(character, chosen)
    this.cache.set(key, pending)
    return pending
  }

  private async build(character: Character, saved: Rig | null): Promise<ActorAsset> {
    if (!character.sprite) {
      return { layout: null, hasBones: false, fitted: false, bitmap: null }
    }
    try {
      // A pose is the frame she framed in the animator, so it beats the flat
      // drawing — same rule the stories and the PDF use.
      const bitmap = await createImageBitmap(character.pose ?? character.sprite)
      // The mask is read even when a rig was saved: the skin mesh needs to know
      // where the ink is, not just where the bones are.
      const mask = await maskOfSprite(character.sprite)
      let resolved = saved
      let fitted = false
      if (!resolved) {
        resolved = fitRig(mask)
        fitted = Boolean(resolved)
      }
      const useBones = Boolean(resolved)
      const settled = resolved ?? DEFAULT_RIG
      const layout = makeLayout(bitmap, settled, mask)
      layout.mesh = buildMesh(settled, SCENE_COLUMNS, SCENE_ROWS, mask)
      return { layout, hasBones: useBones, fitted, bitmap }
    } catch {
      return { layout: null, hasBones: false, fitted: false, bitmap: null }
    }
  }

  /** Frees the bitmaps when the studio closes, so a phone gets its memory back. */
  dispose(): void {
    for (const entry of this.cache.values()) {
      void entry.then((built) => built.bitmap?.close()).catch(() => undefined)
    }
    this.cache.clear()
  }
}
