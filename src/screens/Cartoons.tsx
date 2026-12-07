import { useEffect, useRef, useState } from 'react'
import type { Character } from '../types'
import type { Cartoon } from '../lib/cartoon'
import { cartoonDuration, cartoonTitle, leadCharacterId, shotAt } from '../lib/cartoon'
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
}

/**
 * The cartoon shelf: one card per cartoon, newest first.
 *
 * Each card is drawn by the real renderer, so what she sees is shot one — not a
 * separate thumbnail design that can drift.
 */
export default function Cartoons({ cartoons, characters, onCreate, onOpen, onPlay, onDelete }: Props) {
  const sorted = [...cartoons].sort((a, b) => b.updatedAt - a.updatedAt)
  const [menuFor, setMenuFor] = useState<string | null>(null)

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
    )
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
          <p>Cartoons need a cast. Draw or photograph a character first, then come back here.</p>
          <a className="btn btn-primary" href="#/cast">
            Make a character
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
              aria-label={`Open ${cartoonTitle(cartoon)}`}
            >
              <span className="cartoon-preview">
                <CartoonThumb
                  cartoon={cartoon}
                  lookup={lookup}
                  scratch={scratch}
                  lead={leadCharacterId(cartoon)}
                />
              </span>
              <span className="story-meta">
                <strong>{cartoonTitle(cartoon)}</strong>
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
              aria-label={`Play ${cartoonTitle(cartoon)}`}
            >
              ▶ Play
            </button>
            <button
              type="button"
              className="cartoon-more"
              aria-label={`More for ${cartoonTitle(cartoon)}`}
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
}

function CartoonThumb({ cartoon, lookup, scratch, lead }: ThumbProps) {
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
      renderShot(context, canvas.width, first, lookup, scratch.current!, 0, { stagger: false })
    }
    paint()
    const frame = window.requestAnimationFrame(paint)
    const timer = window.setTimeout(paint, 220)
    return () => {
      window.cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [first, lookup, scratch])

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
