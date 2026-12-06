import { useEffect, useRef } from 'react'
import type { Character } from '../types'
import type { Actor } from '../lib/scene'
import { poseAt } from '../lib/motions'
import { ActorAssets, type ActorAsset } from './actorAssets'
import { STAGE, paintActor } from './stage'

type Props = {
  actors: Actor[]
  characters: Character[]
  /** Pauses the clock for everyone at once. */
  playing: boolean
  /** Bumped whenever the scene changes, so the loop picks up a new actor or spot. */
  revision: number
  onTapped?: (actorId: string) => void
  onPickedUp?: (actorId: string, x: number, y: number) => void
  onDragged?: (x: number, y: number) => void
  onDropped?: () => void
  /** The actor whose bubble is open. */
  activeId?: string | null
}

/**
 * One stage for the whole cast: every actor is stamped on in turn, every frame.
 *
 * Layouts are prepared when the scene changes, never inside the frame loop — a
 * promise per actor per frame would bring a phone to its knees.
 */
export default function SceneStage({
  actors,
  characters,
  playing,
  revision,
  onTapped,
  onPickedUp,
  onDragged,
  onDropped,
  activeId,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const assets = useRef(new ActorAssets())
  const layouts = useRef(new Map<string, ActorAsset>())
  const scratch = useRef<HTMLCanvasElement | null>(null)
  const clock = useRef(0)
  const drag = useRef<{ actorId: string; moved: boolean } | null>(null)
  const live = useRef({ actors, playing, activeId })
  live.current = { actors, playing, activeId }

  useEffect(() => {
    const bank = assets.current
    return () => bank.dispose()
  }, [])

  // Build (or reuse) one layout per character in the scene.
  useEffect(() => {
    let alive = true
    const byId = new Map(characters.map((character) => [character.id, character]))
    const wanted = new Map<string, Character>()
    for (const actor of actors) {
      const character = byId.get(actor.characterId)
      if (character) wanted.set(character.id, character)
    }
    void Promise.all(
      [...wanted.values()].map(async (character) => {
        const asset = await assets.current.asset(character, null)
        if (alive) layouts.current.set(character.id, asset)
      }),
    )
    return () => {
      alive = false
    }
  }, [characters, actors])

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!context) return
    if (!scratch.current) {
      scratch.current = document.createElement('canvas')
      scratch.current.width = STAGE
      scratch.current.height = STAGE
    }
    const pad = scratch.current
    let frame = 0
    let last = performance.now()

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const dt = Math.min(0.08, Math.max(0, (now - last) / 1000))
      last = now
      const state = live.current
      if (state.playing) clock.current += dt

      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, STAGE, STAGE)

      // Back to front, so a nearer actor overlaps a farther one.
      for (const actor of [...state.actors].sort((a, b) => a.y - b.y)) {
        const asset = layouts.current.get(actor.characterId)
        if (!asset?.layout) continue
        paintActor(context, pad, asset.layout, poseAt(actor.motion, clock.current), {
          stage: STAGE,
          x: actor.x,
          y: actor.y,
          scale: actor.scale,
          facing: actor.facing,
          useBones: actor.hasBones && asset.hasBones,
        })
      }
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

  /** The actor under the finger, front-most first. */
  const actorAt = (x: number, y: number): Actor | null => {
    for (const actor of [...live.current.actors].sort((a, b) => b.y - a.y)) {
      const halfWidth = (actor.scale * 0.34) / 2
      const height = actor.scale * 0.94
      if (Math.abs(x - actor.x) <= halfWidth && y <= actor.y && y >= actor.y - height) return actor
    }
    return null
  }

  const down = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const point = pointOf(event)
    const actor = actorAt(point.x, point.y)
    if (!actor) {
      onTapped?.('')
      return
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = { actorId: actor.id, moved: false }
    // The pointer position, not the actor's: the editor keeps the grab offset so
    // an actor does not jump under the finger on the first move.
    onPickedUp?.(actor.id, point.x, point.y)
  }

  const move = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const current = drag.current
    if (!current) return
    const point = pointOf(event)
    current.moved = true
    onDragged?.(point.x, point.y)
  }

  const up = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const current = drag.current
    drag.current = null
    if (!current) return
    if (!current.moved) {
      // A tap selects; a drag only moves. Otherwise placing an actor would also
      // open their bubble, which is confusing.
      onTapped?.(current.actorId)
      return
    }
    onDropped?.()
    void event
  }

  return (
    <canvas
      ref={canvasRef}
      className="scene-canvas"
      width={STAGE}
      height={STAGE}
      aria-label="Cartoon stage"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    />
  )
}
