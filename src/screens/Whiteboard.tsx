import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { Rig } from '../lib/rig'
import {
  SKETCH_COLORS,
  SKETCH_SIZES,
  penWidth,
  pressureOf,
  strokeDots,
  type Point,
} from '../lib/sketch'
import { findParts, nextKind, partLabel, type Box, type PartKind } from '../lib/whiteboard'
import type { AiStatus } from '../lib/poseModel'
import { cutOut, squareBackdrop } from '../lib/cutout'

/**
 * The page she draws on: landscape, like a sheet of paper on a table.
 *
 * Internal pixels are fixed, so a cut-up box means the same thing on every screen.
 * 16:10 landscape is wide enough for a person, a dog and a hill side by side.
 */
const PAGE = { width: 1280, height: 800 }
const MASK_WIDTH = 640
const UNDO_STEPS = 12
const DRAFT_KEY = 'mustacreates-page'

const INKS = SKETCH_COLORS.slice(0, 10)

export type KeptPart = {
  kind: PartKind
  name: string
  blob: Blob
  rig: Rig | null
}

type Draft = {
  key: string
  box: Box
  kind: PartKind
  name: string
  reason: string
  confidence: 'good' | 'maybe'
}

type Props = {
  /** Her name, so the page can say hello instead of feeling like a tool. */
  name: string
  aiStatus?: AiStatus
  onCreateCartoon: () => void
  onCreateStory: () => void
  onKeep: (parts: KeptPart[]) => Promise<void> | void
  onOpenCartoons: () => void
  onOpenStories: () => void
  onOpenThings: () => void
  onOpenSettings: () => void
}

const KIND_ICON: Record<PartKind, string> = {
  person: '👧',
  animal: '🐾',
  thing: '🧸',
  place: '🏞',
}

const KIND_WORD: Record<PartKind, string> = {
  person: 'Person',
  animal: 'Animal',
  thing: 'Thing',
  place: 'Place',
}

/**
 * The whiteboard.
 *
 * She fills the page the way she fills paper — a person, a dog, a hill, a scribble —
 * taps one button, and the app hands the page back as separate things she can keep.
 * Everything after that (a story, a cartoon) starts from those things, so drawing is
 * the only thing she has to do by hand.
 *
 * The isolation is real geometry; the naming is a guess she can overrule. Both are
 * said plainly on screen, because a child who is told "it thinks that is a dog"
 * learns to distrust the button when it is wrong.
 */
export default function Whiteboard({
  name,
  aiStatus,
  onCreateCartoon,
  onCreateStory,
  onKeep,
  onOpenCartoons,
  onOpenStories,
  onOpenThings,
  onOpenSettings,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const stroke = useRef<{ pointer: number; at: Point; width: number } | null>(null)
  const history = useRef<string[]>([])
  const undoRun = useRef(0)

  const [steps, setSteps] = useState(0)
  const [color, setColor] = useState(INKS[0].value)
  const [size, setSize] = useState(SKETCH_SIZES[1].value)
  const [eraser, setEraser] = useState(false)
  const [hasInk, setHasInk] = useState(false)
  const [phase, setPhase] = useState<'draw' | 'review' | 'kept'>('draw')
  const [drafts, setDrafts] = useState<Draft[]>([])
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(0)
  // Which drawing the AI is reading, and how many are left. A phone can take a
  // second or two per drawing, and a still button looks broken.
  const [reading, setReading] = useState<{ name: string; index: number; total: number } | null>(null)

  const context = () => canvasRef.current?.getContext('2d', { willReadFrequently: true }) ?? null

  // The page survives a trip to another screen: she should not lose a drawing to a
  // tap on the wrong button.
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    try {
      const savedPage = sessionStorage.getItem(DRAFT_KEY)
      if (!savedPage) return
      const image = new Image()
      image.onload = () => {
        ctx.drawImage(image, 0, 0)
        setHasInk(true)
      }
      image.src = savedPage
    } catch {
      // No storage, or a page too big for it: an empty sheet is a fine start.
    }
  }, [])

  const keep = () => {
    try {
      const canvas = canvasRef.current
      if (canvas) sessionStorage.setItem(DRAFT_KEY, canvas.toDataURL())
    } catch {
      // Storage full. Nothing else to do, and nowhere to tell her without noise.
    }
  }

  const pointOf = (event: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) / rect.width) * PAGE.width,
      y: ((event.clientY - rect.top) / rect.height) * PAGE.height,
    }
  }

  const stamp = (at: Point, width: number) => {
    const ctx = context()
    if (!ctx) return
    ctx.globalCompositeOperation = eraser ? 'destination-out' : 'source-over'
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(at.x, at.y, Math.max(0.5, width / 2), 0, Math.PI * 2)
    ctx.fill()
  }

  const remember = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    undoRun.current += 1
    history.current.push(canvas.toDataURL())
    if (history.current.length > UNDO_STEPS) history.current.shift()
    setSteps(history.current.length)
  }

  const refreshInk = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d', { willReadFrequently: true })
    if (!canvas || !ctx) return setHasInk(false)
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    let inked = false
    for (let index = 3; index < image.data.length; index += 4) {
      if (image.data[index] > 20) {
        inked = true
        break
      }
    }
    setHasInk(inked)
  }

  const start = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (stroke.current) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    remember()
    const at = pointOf(event)
    const width = penWidth(size, pressureOf(event.pointerType, event.pressure)) * 1.6
    stroke.current = { pointer: event.pointerId, at, width }
    stamp(at, width)
  }

  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const current = stroke.current
    if (!current || current.pointer !== event.pointerId) return
    const next = pointOf(event)
    const width = penWidth(size, pressureOf(event.pointerType, event.pressure)) * 1.6
    const spacing = Math.max(1, Math.min(4, Math.min(current.width, width) / 5))
    const dots = strokeDots(current.at, next, spacing)
    dots.forEach((dot, index) => {
      const mix = (index + 1) / dots.length
      stamp(dot, current.width + (width - current.width) * mix)
    })
    stroke.current = { pointer: current.pointer, at: next, width }
  }

  const end = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (stroke.current?.pointer !== event.pointerId) return
    stroke.current = null
    refreshInk()
    keep()
  }

  const undo = () => {
    const previous = history.current.pop()
    setSteps(history.current.length)
    const ctx = context()
    if (!ctx) return
    if (previous) {
      const run = ++undoRun.current
      const image = new Image()
      image.onload = () => {
        if (undoRun.current !== run) return
        ctx.clearRect(0, 0, PAGE.width, PAGE.height)
        ctx.drawImage(image, 0, 0)
        refreshInk()
        keep()
      }
      image.src = previous
      return
    }
    // Nothing left to undo: a blank page is still a sensible answer.
    ctx.clearRect(0, 0, PAGE.width, PAGE.height)
    refreshInk()
    keep()
  }

  const wipe = () => {
    const ctx = context()
    if (!ctx) return
    remember()
    ctx.clearRect(0, 0, PAGE.width, PAGE.height)
    setHasInk(false)
    try {
      sessionStorage.removeItem(DRAFT_KEY)
    } catch {
      // Nothing to clear.
    }
  }

  /** The page as a small ink mask: cheap to label, exact enough to crop from. */
  const readMask = (canvas: HTMLCanvasElement) => {
    const scale = MASK_WIDTH / PAGE.width
    const width = MASK_WIDTH
    const height = Math.round(PAGE.height * scale)
    const small = document.createElement('canvas')
    small.width = width
    small.height = height
    const ctx = small.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(canvas, 0, 0, width, height)
    const image = ctx.getImageData(0, 0, width, height)
    return { mask: { data: image.data, width, height }, scale }
  }

  const cut = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    const read = readMask(canvas)
    if (!read) return
    const found = findParts(read.mask, { gap: 2, minPixels: 30 }).slice(0, 12)
    if (found.length === 0) {
      setNote('Nothing on the page yet. Draw something first.')
      return
    }

    // Mask pixels back to page pixels, so the crop matches what she sees.
    const toPage = (value: number) => Math.round(value / read.scale)
    const counts: Record<PartKind, number> = { person: 0, animal: 0, thing: 0, place: 0 }
    const next: Draft[] = found.map((part, index) => {
      const box: Box = {
        left: toPage(part.box.left),
        top: toPage(part.box.top),
        right: toPage(part.box.right),
        bottom: toPage(part.box.bottom),
      }
      const kindIndex = counts[part.kind]
      counts[part.kind] += 1
      return {
        key: `${Date.now()}-${index}`,
        box,
        kind: part.kind,
        name: partLabel(part.kind, kindIndex),
        reason: part.reason,
        confidence: part.confidence,
      }
    })

    setDrafts(next)
    setNote('')
    setPhase('review')
  }

  const changeKind = (key: string) => {
    setDrafts((previous) =>
      previous.map((draft) => {
        if (draft.key !== key) return draft
        const kind = nextKind(draft.kind)
        // The name follows the kind unless she has renamed it herself.
        const autoNamed = draft.name === partLabel(draft.kind, 0) || /^(Person|Animal|Thing|Place)/.test(draft.name)
        return { ...draft, kind, name: autoNamed ? partLabel(kind, 0) : draft.name }
      }),
    )
  }

  /**
   * Keeps everything on the review card, and never strands her if it cannot.
   *
   * A cut-out, a crop or a save can fail (a full disk, a drawing too big, a phone
   * that runs out of memory). Whatever fails is counted, the rest are still kept,
   * and a failure leaves her on the review cards with her page untouched, so one
   * tap tries again. The button must never stay on "Keeping…".
   */
  const keepParts = async () => {
    const canvas = canvasRef.current
    if (!canvas || drafts.length === 0) return
    setBusy(true)
    setNote('')
    const parts: KeptPart[] = []
    let failed = 0
    // A place is a picture, not a person: it is not read by the AI, so it does not
    // count towards "2 of 5".
    const total = drafts.filter((draft) => draft.kind !== 'place').length
    let read = 0
    try {
      for (const draft of drafts) {
        try {
          if (draft.kind === 'place') {
            const blob = await squareBackdrop(canvas, draft.box)
            if (!blob) {
              failed += 1
              continue
            }
            parts.push({ kind: 'place', name: draft.name, blob, rig: null })
            continue
          }
          read += 1
          const index = read
          const cutout = await cutOut(canvas, draft.box, {
            // People and animals both keep the AI skeleton; a thing stands still.
            rig: draft.kind === 'person' || draft.kind === 'animal',
            label: draft.name,
            onRead: () => setReading({ name: draft.name, index, total }),
          })
          if (!cutout) {
            failed += 1
            continue
          }
          parts.push({ kind: draft.kind, name: draft.name, blob: cutout.blob, rig: cutout.rig })
        } catch {
          failed += 1
        }
      }
      if (parts.length === 0) throw new Error('nothing could be kept')
      await onKeep(parts)
      setSaved(parts.length)
      setDrafts([])
      setNote(
        failed === 0
          ? ''
          : `${failed} ${failed === 1 ? 'drawing' : 'drawings'} could not be kept. Your page is still here — try again?`,
      )
      setPhase('kept')
    } catch {
      setNote(
        parts.length === 0
          ? 'I could not keep that. Your page is still here — try again?'
          : 'I could not save them all. Your page is still here — try again?',
      )
    } finally {
      setReading(null)
      setBusy(false)
    }
  }

  return (
    <div className={`board ${phase === 'draw' ? '' : 'board-review'}`}>
      <header className="board-top">
        <div className="board-brand">
          <span className="mark" aria-hidden="true">
            M
          </span>
          <span>
            <strong>Hi, {name}!</strong>
            <small>This is your drawing table</small>
          </span>
        </div>
        <div className="board-links">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onOpenCartoons}
            aria-label="Cartoons"
          >
            <span aria-hidden="true">🎬</span>
            <span className="board-link-word">Cartoons</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onOpenStories}
            aria-label="Stories"
          >
            <span aria-hidden="true">📖</span>
            <span className="board-link-word">Stories</span>
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onOpenThings}
            aria-label="Things you made"
          >
            <span aria-hidden="true">✎</span>
            <span className="board-link-word">Things</span>
          </button>
          {aiStatus && aiStatus.state !== 'idle' && (
            <span
              className={`ai-pill ai-pill-${aiStatus.state}`}
              role="status"
              aria-live="polite"
            >
              {aiStatus.state === 'downloading'
                ? `Getting AI ready… ${aiStatus.percent}%`
                : aiStatus.state === 'scanning'
                  ? 'Scanning…'
                  : aiStatus.state === 'ready'
                    ? aiStatus.scanned === 'rig'
                      ? '🦴 Skeleton ready'
                      : 'AI ready'
                    : 'AI offline'}
            </span>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm board-gear"
            onClick={onOpenSettings}
            aria-label="Settings"
          >
            ⚙
          </button>
        </div>
      </header>

      <p className="board-rotate">Turn your phone sideways for a big page ↻</p>

      <div className={`board-paper ${phase === 'draw' ? '' : 'is-hidden'}`}>
        <canvas
          ref={canvasRef}
          className="board-canvas"
          width={PAGE.width}
          height={PAGE.height}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          aria-label="Drawing page"
        />
        {!hasInk && phase === 'draw' && (
          <p className="board-empty" aria-hidden="true">
            Dump it all here — people, a dog, a tree, a scribble.
          </p>
        )}
      </div>

      {phase === 'draw' && (
        <>
          <div className="board-tools" role="toolbar" aria-label="Drawing tools">
            <div className="board-inks" role="group" aria-label="Colour">
              {INKS.map((ink) => (
                <button
                  key={ink.value}
                  type="button"
                  className={`swatch ${!eraser && color === ink.value ? 'on' : ''}`}
                  style={{ background: ink.value }}
                  aria-label={ink.name}
                  aria-pressed={!eraser && color === ink.value}
                  onClick={() => {
                    setColor(ink.value)
                    setEraser(false)
                  }}
                />
              ))}
            </div>
            <div className="board-buttons">
              <button type="button" className={`btn btn-ghost btn-sm ${eraser ? 'on' : ''}`} aria-pressed={eraser} onClick={() => setEraser(!eraser)}>
                Rubber
              </button>
              {SKETCH_SIZES.map((entry) => (
                <button
                  key={entry.value}
                  type="button"
                  className={`size-btn ${size === entry.value ? 'on' : ''}`}
                  aria-label={`${entry.name} pen`}
                  aria-pressed={size === entry.value}
                  onClick={() => setSize(entry.value)}
                >
                  <span style={{ width: entry.value / 1.6 + 4, height: entry.value / 1.6 + 4 }} />
                </button>
              ))}
              <button type="button" className="btn btn-ghost btn-sm" onClick={undo} disabled={steps === 0}>
                Undo
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={wipe}>
                New page
              </button>
            </div>
          </div>

          <div className="board-cut">
            <p>Draw as much as you like. One tap cuts it into separate things.</p>
            <button type="button" className="cta" onClick={cut}>
              ✂ Cut it up
            </button>
          </div>

          <p className="board-aside">
            In a hurry?{' '}
            <button type="button" className="link-btn" onClick={onCreateCartoon}>
              Make a cartoon now
            </button>{' '}
            — friends are already drawn for you.
          </p>
        </>
      )}

      {phase === 'review' && (
        <section className="board-review-body" aria-labelledby="found-heading">
          <div className="board-review-head">
            <h1 id="found-heading">I found {drafts.length} {drafts.length === 1 ? 'thing' : 'things'}</h1>
            <p>Tap a name to change what it is. Nothing is deleted — this is just what I think.</p>
          </div>

          <div className="board-cards">
            {drafts.map((draft) => (
              <div key={draft.key} className="board-card">
                <div className="board-thumb">
                  <CutPreview source={canvasRef} box={draft.box} />
                  <span className="board-kind-mark" aria-hidden="true">
                    {KIND_ICON[draft.kind]}
                  </span>
                </div>
                <button
                  type="button"
                  className={`board-kind ${draft.confidence}`}
                  onClick={() => changeKind(draft.key)}
                  title={draft.reason}
                >
                  {KIND_WORD[draft.kind]} ↻
                </button>
                <input
                  className="board-name"
                  value={draft.name}
                  aria-label="Name"
                  onChange={(event) =>
                    setDrafts((previous) =>
                      previous.map((item) =>
                        item.key === draft.key ? { ...item, name: event.target.value } : item,
                      ),
                    )
                  }
                />
                <p className="board-why">{draft.reason}</p>
                <button
                  type="button"
                  className="board-drop"
                  aria-label={`Drop ${draft.name}`}
                  onClick={() => setDrafts((previous) => previous.filter((item) => item.key !== draft.key))}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>

          {reading && (
            <p className="board-keep-progress" role="status" aria-live="polite">
              Reading <strong>{reading.name}</strong> — {reading.index} of {reading.total}
              {reading.total - reading.index > 0
                ? `, ${reading.total - reading.index} left`
                : ', last one'}
            </p>
          )}

          <div className="board-review-actions">
            <button type="button" className="btn btn-ghost" onClick={() => setPhase('draw')}>
              ← Back to drawing
            </button>
            <button type="button" className="cta" onClick={() => void keepParts()} disabled={busy || drafts.length === 0}>
              {busy ? 'Keeping…' : `Keep ${drafts.length === 1 ? 'it' : 'them all'}`}
            </button>
          </div>
        </section>
      )}

      {phase === 'kept' && (
        <section className="board-done" aria-labelledby="kept-heading">
          <h1 id="kept-heading">
            {saved} {saved === 1 ? 'thing' : 'things'} saved
          </h1>
          <p>They are in your things now, and a cartoon can use them straight away.</p>
          <div className="board-done-actions">
            <button type="button" className="cta" onClick={onCreateCartoon}>
              🎬 Make a cartoon
            </button>
            <button type="button" className="btn btn-ghost" onClick={onCreateStory}>
              Write a story
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setSaved(0)
                setHasInk(false)
                setPhase('draw')
                const ctx = context()
                ctx?.clearRect(0, 0, PAGE.width, PAGE.height)
                history.current = []
                setSteps(0)
                try {
                  sessionStorage.removeItem(DRAFT_KEY)
                } catch {
                  // Nothing to clear.
                }
              }}
            >
              Draw more
            </button>
          </div>
        </section>
      )}

      {note && (
        <p className="board-note" role="status">
          {note}
        </p>
      )}
      <span className="sr-only" aria-live="polite">
        {phase === 'review' ? `${drafts.length} things found` : ''}
      </span>
    </div>
  )
}

/** A small, cheap copy of one part, drawn straight from the page. */
function CutPreview({
  source,
  box,
}: {
  source: React.RefObject<HTMLCanvasElement | null>
  box: Box
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const width = 132
  const height = 99

  useEffect(() => {
    const canvas = ref.current
    const pageCanvas = source.current
    if (!canvas || !pageCanvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, width, height)
    const boxWidth = Math.max(1, box.right - box.left)
    const boxHeight = Math.max(1, box.bottom - box.top)
    const scale = Math.min(width / boxWidth, height / boxHeight) * 0.86
    const drawWidth = boxWidth * scale
    const drawHeight = boxHeight * scale
    ctx.drawImage(
      pageCanvas,
      box.left,
      box.top,
      boxWidth,
      boxHeight,
      (width - drawWidth) / 2,
      (height - drawHeight) / 2,
      drawWidth,
      drawHeight,
    )
  }, [source, box])

  return <canvas ref={ref} width={width} height={height} className="board-thumb-canvas" />
}
