/**
 * The laid-out drawings a cartoon needs, built once and reused.
 *
 * A scene redraws every frame at 60 fps. Cutting out the drawing and building the
 * skinning mesh on each frame would melt a phone, so each character's layout is
 * created once, keyed by character *and* rig, and shared by every actor using her.
 * Object URLs for the still previews are cached the same way.
 */

import type { Character } from '../types'
import { DEFAULT_RIG, buildMesh, readRig, type Rig } from '../lib/rig'
import { makeLayout, maskOfSprite, type Layout } from './stage'
import { fitRig } from '../lib/rig'

export type ActorAsset = {
  layout: Layout | null
  hasBones: boolean
}

type Entry = ActorAsset & { bitmap: ImageBitmap | null }

const keyOf = (character: Character, rig: Rig | null) =>
  `${character.id}:${rig ? 'rig:' + JSON.stringify(rig) : 'auto'}`

/**
 * Reads the drawing, and either uses her saved skeleton or fits one in memory.
 *
 * Nothing is written to storage here: a fitted skeleton only becomes permanent
 * when she drags a bone or taps "Fit bones" in the animator.
 */
export class ActorAssets {
  private cache = new Map<string, Promise<Entry>>()

  asset(character: Character, rig: Rig | null): Promise<Entry> {
    const key = keyOf(character, rig)
    const hit = this.cache.get(key)
    if (hit) return hit

    const pending = this.build(character, rig)
    this.cache.set(key, pending)
    return pending
  }

  private async build(character: Character, rig: Rig | null): Promise<Entry> {
    if (!character.sprite) return { layout: null, hasBones: false, bitmap: null }
    try {
      // A pose is the frame she framed in the animator, so it beats the flat
      // drawing — same rule the stories and the PDF use.
      const bitmap = await createImageBitmap(character.pose ?? character.sprite)
      let resolved = readRig(rig)
      if (!resolved && character.sprite) {
        const mask = await maskOfSprite(character.sprite)
        resolved = fitRig(mask)
      }
      const useBones = Boolean(resolved)
      const settled = resolved ?? DEFAULT_RIG
      const layout = makeLayout(bitmap, settled)
      layout.mesh = buildMesh(settled)
      return { layout, hasBones: useBones, bitmap }
    } catch {
      return { layout: null, hasBones: false, bitmap: null }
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
