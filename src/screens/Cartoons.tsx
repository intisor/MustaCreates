import { useEffect, useMemo, useRef, useState } from 'react'
import type { Character } from '../types'
import type { Cartoon } from '../lib/cartoon'
import type { Move } from '../lib/motions'
import {
  cartoonDuration,
  leadCharacterId,
  shotAt,
  suggestedCartoonTitle,
} from '../lib/cartoon'
import { characterLabel } from '../lib/names'
import { backgroundByName } from '../lib/scene'
import { timeAgo } from '../lib/format'
import { ActorAssets, type ActorAsset } from '../components/actorAssets'
import { makeScratch, renderShot } from '../components/cartoonRender'

type Props = {
  cartoons: Cartoon[]
  characters: Character[]
  onCreate: () => void
  onOpen: (id: string) => void
  onPlay: (id: string) => void
  /** Deletes through App's deferred delete, so the Undo toast is real. */
  onDelete: (id: string) => void
  /** Her moves, so a card shows the pose she would really see first. */
  moves?: Move[]
}

/**
 * The cartoon shelf: one card per cartoon, newest first.
 *
 * Each card is drawn by the real renderer, so what she sees is shot one — not a
 * separate thumbnail design that can drift.
 */
export default function Cartoons({
  cartoons,
  characters,
  onCreate,
  onOpen,
  onPlay,
  onDelete,
  moves = [],
}: Props) {
  const sorted = [...cartoons].sort((a, b) => b.updatedAt - a.updatedAt)
  const moveIndex = useMemo(() => new Map(moves.map((move) => [move.id, move])), [moves])
  const byId = new Map(characters.map((character) => [character.id, character]))
  /**
   * What to call a cartoon on its card. A blank title borrows the cast and the
   * place, so a shelf never reads as a row of "My cartoon".
   */
  const nameOf = (cartoon: Cartoon) => {
    const shot = cartoon.shots[0]
    const names = shot
      ? shot.actors.map((actor, index) => {
          const character = byId.get(actor.characterId)
          return character ? characterLabel(character, index) : ''
        })
      : []
    return suggestedCartoonTitle(cartoon, names)
  }
  const [menuFor, setMenuFor] = useState<string | null>(null)
  // Bumped when the drawings finish loading, so a card that painted early repaints
  // with its cast instead of showing an empty stage until something else changes.
  const [castTick, setCastTick] = useState(0)

  // A menu left open must not survive a tap somewhere else, or it looks stuck.
  useEffect(() => {
    if (!menuFor) return
    const close = () => setMenuFor(null)
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [menuFor])
  const assets = useRef(new ActorAssets())
  const layouts = useRef(new Map<string, ActorAsset>())
  const scratch = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const bank = assets.current
    return () => bank.dispose()
  }, [])

  useEffect(() => {
    let alive = true
    void Promise.all(
      characters.map(async (character) => {
        const asset = await assets.current.asset(character)
        if (alive) layouts.current.set(character.id, asset)
      }),
    ).then(() => {
      if (alive) setCastTick((tick) => tick + 1)
    })
    return () => {
      alive = false
    }
  }, [characters])

  const lookup = (characterId: string) => layouts.current.get(characterId)

  if (characters.length === 0) {
    return (
      <section>
        <div className="section-head">
          <h1>Cartoons</h1>
          <p>
            Put your characters on a stage, give them a background and a motion, then let them
            talk. Everything moves here.
          </p>
        </div>
        <div className="cartoon-blank">
          <span className="cartoon-blank-mark" aria-hidden="true">
            🎬
          </span>
          <p>
            Cartoons need someone to star in them. Draw or photograph a character — you come
            straight back here when she is saved.
          </p>
          <a className="btn btn-primary" href="#/cast/new">
            Draw someone
          </a>
        </div>
      </section>
    )
  }

  return (
    <section>
      <div className="section-head">
        <h1>Cartoons</h1>
        <p>
          A cartoon is a few shots in a row. Put your cast on a stage, give them something to do,
          and let them talk.
        </p>
      </div>

      <div className="cartoon-grid">
        {sorted.map((cartoon) => (
          <div key={cartoon.id} className="cartoon-card">
            <button
              type="button"
              className="cartoon-open"
              onClick={() => onOpen(cartoon.id)}
              aria-label={`Open ${nameOf(cartoon)}`}
            >
              <span className="cartoon-preview">
                <CartoonThumb
                  cartoon={cartoon}
                  lookup={lookup}
                  scratch={scratch}
                  lead={leadCharacterId(cartoon)}
                  moves={moveIndex}
                  tick={castTick}
                />
              </span>
              <span className="story-meta">
                <strong>{nameOf(cartoon)}</strong>
                <span>
                  {cartoon.shots.length} {cartoon.shots.length === 1 ? 'shot' : 'shots'} ·{' '}
                  {secondsOf(cartoon)} · {timeAgo(cartoon.updatedAt)}
                </span>
              </span>
            </button>
            <button
              type="button"
              className="cartoon-play"
              onClick={() => onPlay(cartoon.id)}
              aria-label={`Play ${nameOf(cartoon)}`}
            >
              ▶ Play
            </button>
            <button
              type="button"
              className="cartoon-more"
              aria-label={`More for ${nameOf(cartoon)}`}
              aria-expanded={menuFor === cartoon.id}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={() => setMenuFor(menuFor === cartoon.id ? null : cartoon.id)}
            >
              ⋯
            </button>
            {menuFor === cartoon.id && (
              <div
                className="cartoon-menu"
                role="menu"
                onPointerDown={(event) => event.stopPropagation()}
              >
                <button type="button" role="menuitem" onClick={() => onOpen(cartoon.id)}>
                  Open
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="danger"
                  onClick={() => {
                    setMenuFor(null)
                    onDelete(cartoon.id)
                  }}
                >
                  Delete
                </button>
              </div>
            )}
          </div>
        ))}

        <button className="cartoon-card new" onClick={onCreate}>
          <span className="new-plus">+</span>
          <strong>New cartoon</strong>
          <span>Start with a stage</span>
        </button>
      </div>

      {sorted.length === 0 && (
        <p className="hint center">No cartoons yet. Tap “New cartoon” to put your cast on a stage.</p>
      )}
    </section>
  )
}

function secondsOf(cartoon: Cartoon): string {
  const seconds = Math.round(cartoonDuration(cartoon) / 100) / 10
  return `${seconds}s`
}

type ThumbProps = {
  cartoon: Cartoon
  lookup: (characterId: string) => ActorAsset | undefined
  scratch: { current: HTMLCanvasElement | null }
  lead: string | null
  moves: Map<string, Move>
  tick: number
}

function CartoonThumb({ cartoon, lookup, scratch, lead, moves, tick }: ThumbProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const first = shotAt(cartoon, 0)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    if (!scratch.current) scratch.current = makeScratch()
    const paint = () => {
      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
      renderShot(context, canvas.width, first, lookup, scratch.current!, 0, {
        stagger: false,
        moves,
      })
    }
    paint()
    const frame = window.requestAnimationFrame(paint)
    const timer = window.setTimeout(paint, 220)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [first, lookup, scratch, moves, tick])

  return (
    <>
      <canvas ref={canvasRef} width={320} height={320} aria-hidden="true" />
      {!lead && (
        <span className="cartoon-preview-empty" aria-hidden="true" style={{ background: backgroundByName(first.background).css }}>
          ✦
        </span>
      )}
    </>
  )
}
