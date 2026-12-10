import { useEffect, useRef } from 'react'
import type { Backdrop, Character, Prop } from '../types'
import type { Cartoon, Shot } from '../lib/cartoon'
import { cartoonDuration, mainLine, shotDuration, shotName } from '../lib/cartoon'
import { ActorAssets, type ActorAsset } from './actorAssets'
import { makeScratch, renderShot } from './cartoonRender'
import { pictureUrl } from '../lib/blobUrl'

type Props = {
  cartoon: Cartoon
  characters: Character[]
  activeId: string
  menuFor: string | null
  onMenu: (shotId: string | null) => void
  onPick: (shotId: string) => void
  onCopy: () => void
  onAdd: () => void
  onMove: (shotId: string, direction: -1 | 1) => void
  onRemove: (shotId: string) => void
  /** Dragging a little actor dot from one shot to another moves her between them. */
  onActorDrop: (actorId: string, fromShotId: string, toShotId: string) => void
  props?: Prop[]
  backdrops?: Backdrop[]
}

const ACTOR_TYPE = 'application/x-mustacreates-shot-actor'

const THUMB = 192

/**
 * One square picture per shot, painted by the same renderer as the stage.
 *
 * Thumbnails are promises to keep: they must not cost a skinning pass every frame.
 * Each shot is painted once per revision, offscreen, and only when its data or the
 * cast actually changed.
 */
export default function ShotStrip({
  cartoon,
  characters,
  activeId,
  menuFor,
  onMenu,
  onPick,
  onCopy,
  onAdd,
  onMove,
  onRemove,
  onActorDrop,
  props = [],
  backdrops = [],
}: Props) {
  const assets = useRef(new ActorAssets())
  const layouts = useRef(new Map<string, ActorAsset>())
  const backdropImages = useRef(new Map<string, HTMLImageElement>())
  const scratch = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const bank = assets.current
    return () => bank.dispose()
  }, [])

  useEffect(() => {
    if (!scratch.current) scratch.current = makeScratch()
    let alive = true
    const byId = new Map(characters.map((character) => [character.id, character]))
    void Promise.all([
      ...[...byId.values()].map(async (character) => {
        const asset = await assets.current.asset(character)
        if (alive) layouts.current.set(character.id, asset)
      }),
      ...props.map(async (prop) => {
        const asset = await assets.current.asset(
          {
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
          },
          null,
        )
        if (alive) layouts.current.set(prop.id, asset)
      }),
    ])
    return () => {
      alive = false
    }
  }, [characters, props])

  useEffect(() => {
    let alive = true
    const urls: string[] = []
    const next = new Map<string, HTMLImageElement>()
    for (const backdrop of backdrops) {
      if (!backdrop.image) continue
      const url = URL.createObjectURL(backdrop.image)
      urls.push(url)
      const img = new Image()
      img.onload = () => {
        if (alive) {
          next.set(backdrop.id, img)
          backdropImages.current = new Map(next)
        }
      }
      img.src = url
    }
    if (backdrops.length === 0) backdropImages.current = new Map()
    return () => {
      alive = false
      for (const url of urls) URL.revokeObjectURL(url)
    }
  }, [backdrops])

  const lookup = (characterId: string) => layouts.current.get(characterId)

  const total = Math.round(cartoonDuration(cartoon) / 100) / 10

  return (
    <div className="shot-strip-wrap">
      <div className="timeline-head">
        <h3>Scenes</h3>
        <span>
          {cartoon.shots.length} {cartoon.shots.length === 1 ? 'scene' : 'scenes'} · {total}s
        </span>
      </div>
      <div className="shot-strip" role="group" aria-label="Scenes in this cartoon">
        {cartoon.shots.map((shot, index) => (
          <ShotThumb
            key={shot.id}
            shot={shot}
            index={index}
            active={shot.id === activeId}
            menuOpen={menuFor === shot.id}
            lookup={lookup}
            backdrops={backdropImages.current}
            scratch={scratch}
            onMenu={() => onMenu(menuFor === shot.id ? null : shot.id)}
            onPick={() => onPick(shot.id)}
            onCopy={onCopy}
            onMove={(direction) => onMove(shot.id, direction)}
            onRemove={() => onRemove(shot.id)}
            onActorDrop={(actorId, fromShotId) => onActorDrop(actorId, fromShotId, shot.id)}
            characters={characters}
            onDragOverActor={(types) => types.includes(ACTOR_TYPE)}
            canRemove={cartoon.shots.length > 1}
            canMoveLeft={index > 0}
            canMoveRight={index < cartoon.shots.length - 1}
          />
        ))}

        <button type="button" className="shot-add" aria-label="Add a scene" onClick={onAdd}>
          <span aria-hidden="true">＋</span>
          <small>New scene</small>
        </button>
      </div>

    </div>
  )
}

type ThumbProps = {
  shot: Shot
  index: number
  active: boolean
  menuOpen: boolean
  lookup: (characterId: string) => ActorAsset | undefined
  backdrops: Map<string, HTMLImageElement>
  scratch: { current: HTMLCanvasElement | null }
  onMenu: () => void
  onPick: () => void
  onCopy: () => void
  onMove: (direction: -1 | 1) => void
  onRemove: (shotId: string) => void
  onActorDrop: (actorId: string, fromShotId: string) => void
  onDragOverActor: (types: readonly string[]) => boolean
  characters: Character[]
  canRemove: boolean
  canMoveLeft: boolean
  canMoveRight: boolean
}

function ShotThumb({
  shot,
  index,
  active,
  menuOpen,
  lookup,
  backdrops,
  scratch,
  onMenu,
  onPick,
  onCopy,
  onMove,
  onRemove,
  onActorDrop,
  onDragOverActor,
  characters,
  canRemove,
  canMoveLeft,
  canMoveRight,
}: ThumbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const longPress = useRef(0)

  // Redraw when the shot changes, or when its cast finally loads. `shot.actors`
  // identity is enough: every edit in the model returns a new array.
  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    if (!scratch.current) scratch.current = makeScratch()
    // Give the asset promises a beat to settle, then paint.
    let frame = 0
    const paint = () => {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, THUMB, THUMB)
      renderShot(context, THUMB, shot, lookup, scratch.current!, 0, {
        stagger: false,
        backdrops,
      })
    }
    paint()
    frame = window.requestAnimationFrame(paint)
    const timer = window.setTimeout(paint, 180)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [shot, lookup, scratch])

  const line = mainLine(shot)

  return (
    <div
      className={`shot-thumb ${active ? 'on' : ''}`}
      onDragOver={(event) => {
        if (!onDragOverActor(event.dataTransfer.types)) return
        event.preventDefault()
      }}
      onDrop={(event) => {
        const actorId = event.dataTransfer.getData(ACTOR_TYPE)
        const fromShotId = event.dataTransfer.getData(`${ACTOR_TYPE}-from`)
        if (!actorId || !fromShotId) return
        event.preventDefault()
        onActorDrop(actorId, fromShotId)
      }}
    >
      <button
        type="button"
        className="shot-pick"
        onClick={onPick}
        aria-label={`Scene ${index + 1}: ${shotName(shot.name, index)}`}
      >
        <canvas ref={canvasRef} width={THUMB} height={THUMB} aria-hidden="true" />
        <span className="shot-number">{index + 1}</span>
        {line?.text.trim() && <span className="shot-said" aria-hidden="true">💬</span>}
        <span className="shot-seconds">{(shotDuration(shot) / 1000).toFixed(1)}s</span>
      </button>
      <span className="shot-name">{shotName(shot.name, index)}</span>
      {shot.actors.length > 0 && (
        <span className="shot-cast" aria-hidden="true">
          {shot.actors.slice(0, 5).map((actor) => {
            const character = characters.find((item) => item.id === actor.characterId)
            const url = character ? pictureUrl(character) : null
            return (
              <span
                key={actor.id}
                className="shot-dot"
                draggable
                title="Drag to another shot"
                onDragStart={(event) => {
                  event.dataTransfer.setData(ACTOR_TYPE, actor.id)
                  event.dataTransfer.setData(`${ACTOR_TYPE}-from`, shot.id)
                  event.dataTransfer.effectAllowed = 'move'
                }}
              >
                {url ? <img src={url} alt="" /> : null}
              </span>
            )
          })}
          {shot.actors.length > 5 && <span className="shot-more-count">+{shot.actors.length - 5}</span>}
        </span>
      )}
      <button
        type="button"
        className="shot-more"
        aria-label={`More for scene ${index + 1}`}
        aria-expanded={menuOpen}
        onPointerDown={() => {
          longPress.current = window.setTimeout(onMenu, 420)
        }}
        onPointerUp={() => window.clearTimeout(longPress.current)}
        onPointerLeave={() => window.clearTimeout(longPress.current)}
        onClick={onMenu}
      >
        ⋯
      </button>
      {menuOpen && (
        <div className="shot-menu" role="menu">
          <button type="button" role="menuitem" onClick={onCopy}>
            Copy this scene
          </button>
          <button type="button" role="menuitem" disabled={!canMoveLeft} onClick={() => onMove(-1)}>
            Move earlier
          </button>
          <button type="button" role="menuitem" disabled={!canMoveRight} onClick={() => onMove(1)}>
            Move later
          </button>
          <button
            type="button"
            role="menuitem"
            disabled={!canRemove}
            onClick={() => onRemove(shot.id)}
          >
            Delete this scene
          </button>
        </div>
      )}
    </div>
  )
}
