import { useEffect, useRef } from 'react'
import type { Backdrop, Character, Prop } from '../types'
import type { Shot } from '../lib/cartoon'
import type { Move } from '../lib/motions'
import { ActorAssets, type ActorAsset } from './actorAssets'
import { makeScratch, paintSelection, renderShot } from './cartoonRender'
import { actorBox, actorHit } from './stage'

type Props = {
  shot: Shot
  characters: Character[]
  /** Pauses the clock for the whole shot. */
  playing: boolean
  /** Bumped whenever the shot changes, so the loop picks up a new actor or spot. */
  revision: number
  /** The actor whose ring and bubble are open. */
  selectedId: string | null
  onSelect: (actorId: string | null) => void
  /** Live position while dragging, in frame fractions. */
  onMove: (actorId: string, x: number, y: number) => void
  /** Live scale while pinching or dragging the size handle. */
  onResize: (actorId: string, scale: number) => void
  /** Called once when a drag or pinch ends, so history can coalesce. */
  onCommit?: () => void
  /** A character being dragged from the cast tray, shown as a landing ghost. */
  incoming?: { characterId: string; x: number; y: number } | null
  /** Her invented moves, so an actor with one really performs it. */
  moves?: Move[]
  props?: Prop[]
  backdrops?: Backdrop[]
}

type Drag =
  | { kind: 'move'; actorId: string; dx: number; dy: number }
  | { kind: 'pinch'; actorId: string; startDistance: number; startScale: number }

/**
 * The stage: one square canvas, painted by the shared renderer.
 *
 * The size is in CSS pixels and the backing store is scaled by the device pixel
 * ratio, so a 1080 phone does not blur her drawings. Every pointer position is
 * converted to frame fractions before it reaches the editor, so the scene model
 * stays resolution-independent.
 */
export default function CartoonStage({
  shot,
  characters,
  playing,
  revision,
  selectedId,
  onSelect,
  onMove,
  onResize,
  onCommit,
  incoming,
  moves,
  props = [],
  backdrops = [],
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const assets = useRef(new ActorAssets())
  const layouts = useRef(new Map<string, ActorAsset>())
  const backdropImages = useRef(new Map<string, HTMLImageElement>())
  const scratch = useRef<HTMLCanvasElement | null>(null)
  const clock = useRef(0)
  const drag = useRef<Drag | null>(null)
  const live = useRef({ shot, playing, selectedId, incoming, moves })
  live.current = { shot, playing, selectedId, incoming, moves }
  // Built once per change, not once per frame: the loop reads it 30 times a second.
  const moveIndex = useRef(new Map<string, Move>())
  useEffect(() => {
    moveIndex.current = new Map((moves ?? []).map((move) => [move.id, move]))
  }, [moves])

  useEffect(() => {
    const bank = assets.current
    return () => bank.dispose()
  }, [])

  // Build (or reuse) one layout per character on stage. Saved rigs are honoured by
  // the bank itself; a character with no skeleton is fitted once and cached.
  useEffect(() => {
    let alive = true
    const byId = new Map(characters.map((character) => [character.id, character]))
    const propById = new Map(props.map((item) => [item.id, item]))
    const wantedChars = new Map<string, Character>()
    const wantedProps = new Map<string, Prop>()
    for (const actor of shot.actors) {
      if (actor.kind === 'prop') {
        const prop = propById.get(actor.characterId)
        if (prop) wantedProps.set(prop.id, prop)
      } else {
        const character = byId.get(actor.characterId)
        if (character) wantedChars.set(character.id, character)
      }
    }
    void Promise.all([
      ...[...wantedChars.values()].map(async (character) => {
        const asset = await assets.current.asset(character)
        if (alive) layouts.current.set(character.id, asset)
      }),
      ...[...wantedProps.values()].map(async (prop) => {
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
  }, [characters, props, shot.actors])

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

  // Resize the backing store to the element, so the drawing is sharp on a phone.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = () => {
      const rect = canvas.getBoundingClientRect()
      if (!rect.width) return
      const ratio = Math.min(2.5, window.devicePixelRatio || 1)
      const side = Math.round(rect.width * ratio)
      if (canvas.width !== side) {
        canvas.width = side
        canvas.height = side
      }
    }
    resize()
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(resize) : null
    observer?.observe(canvas)
    window.addEventListener('resize', resize)
    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', resize)
    }
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    if (!scratch.current) scratch.current = makeScratch()
    const pad = scratch.current

    let frame = 0
    let last = performance.now()
    const lookup = (characterId: string) => layouts.current.get(characterId)

    const paint = (now?: number) => {
      const state = live.current
      if (now !== undefined && state.playing) {
        const dt = Math.min(0.08, Math.max(0, (now - last) / 1000))
        clock.current += dt
      }
      last = now ?? last

      const size = canvas.width
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, size, size)
      // One backdrop, one pass of actors, then the overlays. Each actor's motion is
      // staggered by `renderShot`, so two actors never move in perfect lockstep.
      renderShot(context, size, state.shot, lookup, pad, clock.current * 1000, {
        moves: moveIndex.current,
        backdrops: backdropImages.current,
      })
      if (state.selectedId) paintSelection(context, size, state.selectedId, state.shot)
      if (state.incoming) paintLanding(context, size, state.incoming)
    }

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      paint(now)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [revision])

  const pointOf = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    if (rect.width === 0) return { x: 0.5, y: 0.5 }
    return {
      x: (event.clientX - rect.left) / rect.width,
      y: (event.clientY - rect.top) / rect.height,
    }
  }

  const canvasSize = () => canvasRef.current?.getBoundingClientRect().width || 1

  /** The front-most actor whose drawing is under the finger. */
  const actorAt = (x: number, y: number): { actorId: string; asset: ActorAsset } | null => {
    const size = canvasSize()
    const point = { x: x * size, y: y * size }
    const ordered = [...live.current.shot.actors].sort((a, b) => b.y - a.y)
    for (const actor of ordered) {
      const asset = layouts.current.get(actor.characterId)
      if (!asset?.layout) continue
      if (actorHit(asset.layout, { stage: size, x: actor.x, y: actor.y, scale: actor.scale }, point)) {
        return { actorId: actor.id, asset }
      }
    }
    return null
  }

  const pointers = useRef(new Map<number, { x: number; y: number }>())

  const distance = () => {
    const [a, b] = [...pointers.current.values()]
    if (!a || !b) return 0
    return Math.hypot(a.x - b.x, a.y - b.y)
  }

  const down = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const point = pointOf(event)
    event.currentTarget.setPointerCapture(event.pointerId)
    pointers.current.set(event.pointerId, point)

    // Second finger: pinch to resize whatever is selected.
    if (pointers.current.size === 2) {
      const actorId = live.current.selectedId
      const actor = live.current.shot.actors.find((item) => item.id === actorId)
      if (actor) {
        drag.current = {
          kind: 'pinch',
          actorId: actor.id,
          startDistance: Math.max(0.0001, distance()),
          startScale: actor.scale,
        }
      }
      return
    }

    const hit = actorAt(point.x, point.y)
    if (!hit) {
      onSelect(null)
      return
    }
    onSelect(hit.actorId)
    const actor = live.current.shot.actors.find((item) => item.id === hit.actorId)
    if (!actor) return
    drag.current = {
      kind: 'move',
      actorId: actor.id,
      // Keep the grab offset, so the actor does not jump under the finger.
      dx: actor.x - point.x,
      dy: actor.y - point.y,
    }
  }

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointers.current.has(event.pointerId)) return
    const point = pointOf(event)
    pointers.current.set(event.pointerId, point)
    const current = drag.current
    if (!current) return

    if (current.kind === 'pinch') {
      const scale = current.startScale * (distance() / current.startDistance)
      onResize(current.actorId, scale)
      return
    }
    onMove(current.actorId, point.x + current.dx, point.y + current.dy)
  }

  const up = (event: React.PointerEvent<HTMLCanvasElement>) => {
    pointers.current.delete(event.pointerId)
    if (pointers.current.size > 0) return
    if (drag.current) onCommit?.()
    drag.current = null
  }

  return (
    <canvas
      ref={canvasRef}
      className="cartoon-canvas"
      width={640}
      height={640}
      aria-label="Cartoon stage"
      data-selected={selectedId ?? ''}
      data-actors={shot.actors.length}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    />
  )
}

/**
 * Where a dragged character will land: a dashed square with a footprint, so the
 * drop reads as "she stands here" rather than "a picture appears".
 */
function paintLanding(
  ctx: CanvasRenderingContext2D,
  size: number,
  spot: { characterId: string; x: number; y: number },
): void {
  const u = size / 640
  const side = size * 0.46
  const left = size * spot.x - side / 2
  const top = size * spot.y - side * 0.94
  ctx.save()
  ctx.setLineDash([9 * u, 7 * u])
  ctx.lineWidth = 2.5 * u
  ctx.strokeStyle = 'rgba(23, 184, 166, 0.95)'
  ctx.fillStyle = 'rgba(23, 184, 166, 0.14)'
  ctx.beginPath()
  ctx.roundRect(left, top, side, side, 18 * u)
  ctx.fill()
  ctx.stroke()
  ctx.setLineDash([])
  ctx.beginPath()
  ctx.ellipse(size * spot.x, size * spot.y, side * 0.36, side * 0.09, 0, 0, Math.PI * 2)
  ctx.fillStyle = 'rgba(23, 184, 166, 0.3)'
  ctx.fill()
  ctx.restore()
}

export { actorBox }
