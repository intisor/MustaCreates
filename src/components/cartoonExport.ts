import type { Backdrop, Character, Prop } from '../types'
import { cartoonTitle, suggestedCartoonTitle, type Cartoon } from '../lib/cartoon'
import { layoutCartoonStrip } from '../lib/cartoonStrip'
import type { Move } from '../lib/motions'
import { characterLabel } from '../lib/names'
import { ActorAssets, type ActorAsset } from './actorAssets'
import { makeScratch, renderShot } from './cartoonRender'

function loadImageUrl(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not load backdrop'))
    img.src = url
  })
}

function propAsCharacter(prop: Prop): Character {
  return {
    id: prop.id,
    name: prop.name,
    sprite: prop.sprite,
    rig: null,
    pose: null,
    age: '',
    powers: '',
    fear: '',
    notes: '',
    createdAt: prop.createdAt,
    updatedAt: prop.updatedAt,
  }
}

/**
 * Renders a cartoon into a single shareable comic-strip PNG using the same
 * `renderShot` painter that drives the stage, filmstrip, and player.
 */
export async function exportCartoonStrip(
  cartoon: Cartoon,
  characters: Character[],
  props: Prop[],
  backdrops: Backdrop[],
  moves: Move[],
  author: string,
): Promise<Blob> {
  const layout = layoutCartoonStrip(cartoon.shots.length)
  const canvas = document.createElement('canvas')
  canvas.width = layout.width
  canvas.height = layout.height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is unavailable')

  const assets = new ActorAssets()
  const bank = new Map<string, ActorAsset>()
  const backdropMap = new Map<string, HTMLImageElement>()
  const objectUrls: string[] = []
  const moveIndex = new Map(moves.map((move) => [move.id, move]))
  const scratch = makeScratch()

  try {
    await Promise.all([
      ...characters.map(async (character) => {
        bank.set(character.id, await assets.asset(character))
      }),
      ...props.map(async (prop) => {
        bank.set(prop.id, await assets.asset(propAsCharacter(prop), null))
      }),
      ...backdrops.map(async (backdrop) => {
        if (!backdrop.image) return
        const url = URL.createObjectURL(backdrop.image)
        objectUrls.push(url)
        try {
          backdropMap.set(backdrop.id, await loadImageUrl(url))
        } catch {
          // Skip unreadable backdrop; renderShot falls back to named background.
        }
      }),
    ])

    ctx.fillStyle = '#fffaf2'
    ctx.fillRect(0, 0, layout.width, layout.height)

    const byId = new Map(characters.map((c) => [c.id, c]))
    const firstActors = cartoon.shots[0]?.actors ?? []
    const names = firstActors.map((actor, index) => {
      const char = byId.get(actor.characterId)
      return char ? characterLabel(char, index) : ''
    })
    const title = cartoon.title.trim()
      ? cartoonTitle(cartoon)
      : suggestedCartoonTitle(cartoon, names)

    ctx.fillStyle = '#1b1726'
    ctx.font = '800 34px "Segoe UI", ui-rounded, system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(title, layout.width / 2, layout.padding + layout.headerHeight / 2 - 4, layout.panelSize)

    const lookup = (characterId: string) => bank.get(characterId)
    cartoon.shots.forEach((shot, index) => {
      const panel = layout.panels[index]
      if (!panel) return
      ctx.save()
      ctx.beginPath()
      ctx.roundRect(panel.x, panel.y, panel.size, panel.size, 20)
      ctx.clip()

      ctx.save()
      ctx.translate(panel.x, panel.y)
      renderShot(ctx, panel.size, shot, lookup, scratch, 0, {
        moves: moveIndex,
        backdrops: backdropMap,
        stagger: false,
      })
      ctx.restore()
      ctx.restore()

      ctx.save()
      ctx.strokeStyle = 'rgba(27, 23, 38, 0.14)'
      ctx.lineWidth = 3
      ctx.beginPath()
      ctx.roundRect(panel.x, panel.y, panel.size, panel.size, 20)
      ctx.stroke()
      ctx.restore()
    })

    const credit = author.trim() ? `by ${author.trim()}` : 'MustaCreates'
    ctx.fillStyle = '#6b657a'
    ctx.font = '600 20px "Segoe UI", ui-rounded, system-ui, -apple-system, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(credit, layout.width / 2, layout.height - layout.padding - layout.footerHeight / 2)

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((result) => resolve(result), 'image/png'),
    )
    if (!blob) throw new Error('Could not export cartoon picture')
    return blob
  } finally {
    assets.dispose()
    for (const url of objectUrls) URL.revokeObjectURL(url)
  }
}
