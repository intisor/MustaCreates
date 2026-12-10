import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import type { Backdrop, Character, Prop } from '../types'
import {
  MAX_HOLD_MS,
  MIN_HOLD_MS,
  addActor,
  addLine,
  addShot,
  clampDropSpot,
  crowdScale,
  duplicateShot,
  ensureShots,
  indexOfShot,
  moveActor,
  moveActorToShot,
  moveShot,
  removeActor,
  removeShot,
  setActorMotion,
  setAllMotions,
  suggestedCartoonTitle,
  updateLine,
  updateShot,
  type Cartoon,
  type SavedScene,
} from '../lib/cartoon'
import { BACKGROUNDS, backgroundByName } from '../lib/scene'
import { MOTIONS, moveHint, type Move } from '../lib/motions'
import { canvasToSticker } from '../lib/image'
import { contentBounds } from '../lib/pixels'
import {
  SKETCH_COLORS,
  SKETCH_SIZES,
  penWidth,
  pressureOf,
  strokeDots,
  type Point,
} from '../lib/sketch'
import { blobUrl, pictureUrl } from '../lib/blobUrl'
import { characterLabel } from '../lib/names'
import { keepScene } from '../lib/world'
import CartoonStage from '../components/CartoonStage'
import ShotStrip from '../components/ShotStrip'
import AutoTextarea from '../components/AutoTextarea'

type Props = {
  cartoon: Cartoon
  characters: Character[]
  props: Prop[]
  backdrops: Backdrop[]
  moves: Move[]
  busy: boolean
  canUndo: boolean
  onUndo: () => void
  onChange: (cartoon: Cartoon) => void
  onCheckpoint: () => void
  onPlay: () => void
  onShare: () => void
  onNewCartoon: () => void
  onCreateCharacter: (blob: Blob) => Promise<Character>
  onCreateProp: (blob: Blob) => Promise<Prop>
  onCreateBackdrop: (blob: Blob) => Promise<Backdrop>
  onKeepScene: (scene: SavedScene) => void
  /** Renames a drawing right after it is made, so she is not stuck with the deck name. */
  onRenameCharacter: (id: string, name: string) => void
}

type DrawKind = 'person' | 'thing' | 'place'
type Drop = { characterId: string; x: number; y: number }

const DRAG_TYPE = 'application/x-mustacreates-character'
const DRAW_SIZE = 720
const DRAW_UNDO_STEPS = 15

async function canvasToSquareBackdrop(canvas: HTMLCanvasElement): Promise<Blob | null> {
  const out = document.createElement('canvas')
  out.width = 1024
  out.height = 1024
  const ctx = out.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#fffaf2'
  ctx.fillRect(0, 0, 1024, 1024)
  ctx.drawImage(canvas, 0, 0, 1024, 1024)
  return new Promise((resolve) => out.toBlob((result) => resolve(result), 'image/png'))
}

/**
 * Unified landscape whitebox cartoon studio.
 *
 * Everything happens in one place: draw directly on the whitebox, put actors
 * and things on stage, type what they say, add scenes, play, and share.
 */
export default function Studio({
  cartoon,
  characters,
  props,
  backdrops,
  moves,
  busy,
  canUndo,
  onUndo,
  onChange,
  onCheckpoint,
  onPlay,
  onShare,
  onNewCartoon,
  onCreateCharacter,
  onCreateProp,
  onCreateBackdrop,
  onKeepScene,
  onRenameCharacter,
}: Props) {
  const [shotId, setShotId] = useState(() => cartoon.shots[0]?.id ?? '')
  const shot = cartoon.shots.find((item) => item.id === shotId) ?? cartoon.shots[0]
  const shotIndex = Math.max(0, indexOfShot(cartoon, shot?.id ?? ''))

  const [selectedId, setSelectedId] = useState<string | null>(
    () => cartoon.shots[0]?.actors[0]?.id ?? null,
  )
  const [speakerId, setSpeakerId] = useState<string | null>(
    () => cartoon.shots[0]?.actors.find((a) => a.kind !== 'prop')?.id ?? null,
  )
  const [ring, setRing] = useState<'size' | null>(null)
  const [playing, setPlaying] = useState(true)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [incoming, setIncoming] = useState<Drop | null>(null)
  const [carrying, setCarrying] = useState<string | null>(null)
  const [keepNote, setKeepNote] = useState<string | null>(null)
  // Set the moment a person is put on the stage: her name is asked for there and then.
  const [naming, setNaming] = useState<{ id: string; value: string } | null>(null)

  // Inline whitebox drawing state — opens automatically on a blank first visit.
  const [drawing, setDrawing] = useState(
    () => characters.length === 0 && (shot?.actors.length ?? 0) === 0,
  )
  const [drawKind, setDrawKind] = useState<DrawKind>('person')
  const [drawColor, setDrawColor] = useState(SKETCH_COLORS[0].value)
  const [drawSize, setDrawSize] = useState(SKETCH_SIZES[1].value)
  const [eraser, setEraser] = useState(false)
  const [hasInk, setHasInk] = useState(false)
  const [drawSteps, setDrawSteps] = useState(0)
  const [savingDraw, setSavingDraw] = useState(false)

  const drawCanvasRef = useRef<HTMLCanvasElement>(null)
  const strokeRef = useRef<{ pointer: number; at: Point; width: number } | null>(null)
  const drawHistory = useRef<string[]>([])
  const dragRef = useRef<{ id: string } | null>(null)

  const byId = useMemo(() => new Map(characters.map((c) => [c.id, c])), [characters])
  const propById = useMemo(() => new Map(props.map((p) => [p.id, p])), [props])

  const selected = shot?.actors.find((actor) => actor.id === selectedId) ?? null
  const background = backgroundByName(shot?.background ?? 'paper')

  useEffect(() => {
    if (!cartoon.shots.some((item) => item.id === shotId)) {
      setShotId(cartoon.shots[0]?.id ?? '')
      setSelectedId(null)
    }
  }, [cartoon.shots, shotId])

  useEffect(() => {
    if (!selected) setRing(null)
  }, [selected])

  useEffect(() => {
    if (!drawing) return
    const ctx = drawCanvasRef.current?.getContext('2d')
    ctx?.clearRect(0, 0, DRAW_SIZE, DRAW_SIZE)
    drawHistory.current = []
    setDrawSteps(0)
    setHasInk(false)
  }, [drawing])

  const change = useCallback(
    (next: Cartoon) => {
      onCheckpoint()
      onChange(ensureShots(next))
    },
    [onChange, onCheckpoint],
  )

  const nameOf = useCallback(
    (actorId: string) => {
      const actor = shot?.actors.find((item) => item.id === actorId)
      if (actor?.kind === 'prop') return propById.get(actor.characterId)?.name ?? 'A thing'
      const character = actor ? byId.get(actor.characterId) : undefined
      const index = actor && shot ? shot.actors.indexOf(actor) : 0
      const base = character ? characterLabel(character, index) : 'Someone'
      if (!shot) return base
      const same = shot.actors.filter((item) => item.characterId === actor?.characterId)
      return same.length > 1 ? `${base} ${same.findIndex((item) => item.id === actorId) + 1}` : base
    },
    [byId, propById, shot],
  )

  const suggested = suggestedCartoonTitle(
    cartoon,
    shot ? shot.actors.map((actor) => nameOf(actor.id)) : [],
  )

  const dropActor = useCallback(
    (characterId: string, x?: number, y?: number, kind: 'character' | 'prop' = 'character') => {
      if (!shot) return
      // Without a finger position she takes the next free spot. Tapping a cast chip
      // used to drop everyone at (0.5, 0.88), so a second tap landed on the first.
      const at = x === undefined || y === undefined ? undefined : { x, y }
      const next = addActor(cartoon, shot.id, characterId, crypto.randomUUID(), at, kind)
      const added = next.shots.find((item) => item.id === shot.id)?.actors.slice(-1)[0]
      change(next)
      setIncoming(null)
      setCarrying(null)
      if (!added) return
      setSelectedId(added.id)
      if (added.kind !== 'prop') setSpeakerId(added.id)
    },
    [cartoon, change, shot],
  )

  /* ---------- Inline whitebox drawing handlers ---------- */

  const drawCtx = () => drawCanvasRef.current?.getContext('2d') ?? null

  const pointOf = (event: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const canvas = drawCanvasRef.current!
    const rect = canvas.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) / rect.width) * DRAW_SIZE,
      y: ((event.clientY - rect.top) / rect.height) * DRAW_SIZE,
    }
  }

  const paintDot = (ctx: CanvasRenderingContext2D, pt: Point, width: number) => {
    ctx.save()
    ctx.globalCompositeOperation = eraser ? 'destination-out' : 'source-over'
    ctx.fillStyle = drawColor
    ctx.beginPath()
    ctx.arc(pt.x, pt.y, width / 2, 0, Math.PI * 2)
    ctx.fill()
    ctx.restore()
  }

  const pushDrawHistory = () => {
    const canvas = drawCanvasRef.current
    if (!canvas) return
    drawHistory.current.push(canvas.toDataURL())
    if (drawHistory.current.length > DRAW_UNDO_STEPS) drawHistory.current.shift()
    setDrawSteps(drawHistory.current.length)
  }

  const refreshInk = () => {
    const ctx = drawCtx()
    if (!ctx) return
    setHasInk(contentBounds(ctx.getImageData(0, 0, DRAW_SIZE, DRAW_SIZE)) !== null)
  }

  const onDrawDown = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (strokeRef.current || savingDraw) return
    const ctx = drawCtx()
    if (!ctx) return
    event.currentTarget.setPointerCapture(event.pointerId)
    pushDrawHistory()
    const at = pointOf(event)
    const width = penWidth(drawSize, pressureOf(event.pointerType, event.pressure))
    strokeRef.current = { pointer: event.pointerId, at, width }
    paintDot(ctx, at, width)
    if (!eraser) setHasInk(true)
  }

  const onDrawMove = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const active = strokeRef.current
    if (!active || active.pointer !== event.pointerId) return
    const ctx = drawCtx()
    if (!ctx) return
    const to = pointOf(event)
    const targetWidth = penWidth(drawSize, pressureOf(event.pointerType, event.pressure))
    const width = active.width + (targetWidth - active.width) * 0.35
    for (const pt of strokeDots(active.at, to)) {
      paintDot(ctx, pt, width)
    }
    active.at = to
    active.width = width
  }

  const onDrawUp = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (!strokeRef.current || strokeRef.current.pointer !== event.pointerId) return
    strokeRef.current = null
    if (eraser) refreshInk()
  }

  const undoDraw = () => {
    const prev = drawHistory.current.pop()
    setDrawSteps(drawHistory.current.length)
    const ctx = drawCtx()
    if (!ctx || !prev) return
    const img = new Image()
    img.onload = () => {
      ctx.clearRect(0, 0, DRAW_SIZE, DRAW_SIZE)
      ctx.drawImage(img, 0, 0)
      refreshInk()
    }
    img.src = prev
  }

  const clearDraw = () => {
    const ctx = drawCtx()
    if (!ctx) return
    pushDrawHistory()
    ctx.clearRect(0, 0, DRAW_SIZE, DRAW_SIZE)
    setHasInk(false)
  }

  const finishDrawing = async () => {
    const canvas = drawCanvasRef.current
    if (!canvas || !hasInk || !shot || savingDraw) return
    setSavingDraw(true)
    try {
      if (drawKind === 'place') {
        const blob = await canvasToSquareBackdrop(canvas)
        if (!blob) return
        const created = await onCreateBackdrop(blob)
        change(updateShot(cartoon, shot.id, { backdropId: created.id }))
      } else if (drawKind === 'thing') {
        const blob = await canvasToSticker(canvas)
        if (!blob) return
        const created = await onCreateProp(blob)
        // No fixed spot: a second drawing must not land on the first one.
        const next = addActor(cartoon, shot.id, created.id, crypto.randomUUID(), undefined, 'prop')
        const added = next.shots.find((s) => s.id === shot.id)?.actors.slice(-1)[0]
        change(next)
        if (added) setSelectedId(added.id)
      } else {
        const blob = await canvasToSticker(canvas)
        if (!blob) return
        const created = await onCreateCharacter(blob)
        const next = addActor(cartoon, shot.id, created.id, crypto.randomUUID(), undefined, 'character')
        const added = next.shots.find((s) => s.id === shot.id)?.actors.slice(-1)[0]
        change(next)
        if (added) {
          setSelectedId(added.id)
          setSpeakerId(added.id)
          setNaming({ id: created.id, value: created.name })
        }
      }
      setDrawing(false)
    } finally {
      setSavingDraw(false)
    }
  }

  /* ---------- Words / Story bubble editing ---------- */

  if (!shot) return null

  const talkers = shot.actors.filter((actor) => actor.kind !== 'prop')
  const effectiveSpeaker =
    speakerId && talkers.some((actor) => actor.id === speakerId) ? speakerId : null
  const activeLine = shot.lines.find((line) => line.speakerId === effectiveSpeaker) ?? null
  const activeText = activeLine?.text ?? ''

  const setSpeakerWords = (text: string) => {
    if (activeLine) {
      change(updateLine(cartoon, shot.id, activeLine.id, { text }))
      return
    }
    if (!text.trim()) return
    const next = addLine(cartoon, shot.id, effectiveSpeaker)
    const added = next.shots.find((item) => item.id === shot.id)?.lines.slice(-1)[0]
    if (!added) return
    change(updateLine(next, shot.id, added.id, { text }))
  }

  return (
    <div className="studio">
      <div className="studio-top">
        <AutoTextarea
          className="studio-title-input"
          rows={1}
          value={cartoon.title}
          placeholder={suggested}
          aria-label="Cartoon title"
          onChange={(event) => change({ ...cartoon, title: event.target.value })}
        />
        <div className="studio-top-actions">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
          >
            ↶ Undo
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onPlay}>
            ▶ Play
          </button>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            disabled={busy}
            onClick={onShare}
          >
            {busy ? 'Sharing…' : 'Share'}
          </button>
          <nav className="studio-library-links" aria-label="Studio library">
            <a href="#/cartoons">Cartoons</a>
            <a href="#/things">Things</a>
            <a href="#/shelf">Stories</a>
          </nav>
        </div>
      </div>

      <div className="studio-workspace">
        <div className="studio-stage-col">
          <div
            className="studio-whitebox"
            style={{ background: background.css }}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes(DRAG_TYPE)) return
              event.preventDefault()
              const rect = event.currentTarget.getBoundingClientRect()
              const spot = clampDropSpot(
                (event.clientX - rect.left) / rect.width,
                (event.clientY - rect.top) / rect.height,
                crowdScale(shot.actors.length),
              )
              setIncoming({ characterId: carrying ?? '', x: spot.x, y: spot.y })
            }}
            onDragLeave={() => setIncoming(null)}
            onDrop={(event) => {
              const id = event.dataTransfer.getData(DRAG_TYPE) || carrying
              if (!id) return
              event.preventDefault()
              const rect = event.currentTarget.getBoundingClientRect()
              const spot = clampDropSpot(
                (event.clientX - rect.left) / rect.width,
                (event.clientY - rect.top) / rect.height,
                crowdScale(shot.actors.length),
              )
              dropActor(id, spot.x, spot.y, propById.has(id) ? 'prop' : 'character')
            }}
          >
            <CartoonStage
              shot={shot}
              characters={characters}
              props={props}
              backdrops={backdrops}
              moves={moves}
              playing={playing && !drawing}
              revision={cartoon.updatedAt}
              selectedId={drawing ? null : selectedId}
              incoming={incoming}
              onSelect={(id) => {
                setSelectedId(id)
                if (!id) {
                  setRing(null)
                } else {
                  const picked = shot.actors.find((actor) => actor.id === id)
                  if (picked && picked.kind !== 'prop') setSpeakerId(picked.id)
                }
              }}
              onMove={(actorId, x, y) => {
                dragRef.current = { id: actorId }
                onChange(moveActor(cartoon, shot.id, actorId, { x, y }))
              }}
              onResize={(actorId, scale) => {
                dragRef.current = { id: actorId }
                onChange(moveActor(cartoon, shot.id, actorId, { scale }))
              }}
              onCommit={() => {
                if (dragRef.current) onCheckpoint()
                dragRef.current = null
              }}
            />

            {drawing && (
              <canvas
                ref={drawCanvasRef}
                width={DRAW_SIZE}
                height={DRAW_SIZE}
                className="studio-draw-overlay"
                aria-label="Drawing whitebox"
                onPointerDown={onDrawDown}
                onPointerMove={onDrawMove}
                onPointerUp={onDrawUp}
                onPointerCancel={onDrawUp}
              />
            )}
          </div>

          {drawing && (
            <div className="studio-draw-bar" role="region" aria-label="Drawing tools">
              <div className="studio-draw-row">
                <div className="studio-draw-kinds" role="group" aria-label="What are you drawing?">
                  {(['person', 'thing', 'place'] as const).map((kind) => (
                    <button
                      key={kind}
                      type="button"
                      className={`pill-btn ${drawKind === kind ? 'on' : ''}`}
                      onClick={() => setDrawKind(kind)}
                    >
                      {kind === 'person' ? 'Person' : kind === 'thing' ? 'Thing' : 'Place'}
                    </button>
                  ))}
                </div>

                <div className="studio-draw-sizes" role="group" aria-label="Brush size">
                  {SKETCH_SIZES.map((s) => (
                    <button
                      key={s.name}
                      type="button"
                      className={`size-btn ${drawSize === s.value ? 'on' : ''}`}
                      aria-label={`${s.name} brush`}
                      onClick={() => setDrawSize(s.value)}
                    >
                      <span
                        className="size-dot"
                        style={{ width: Math.max(6, s.value / 2), height: Math.max(6, s.value / 2) }}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="studio-draw-colors" role="group" aria-label="Colors">
                {SKETCH_COLORS.map((swatch) => (
                  <button
                    key={swatch.name}
                    type="button"
                    className={`swatch ${!eraser && drawColor === swatch.value ? 'on' : ''}`}
                    style={{ backgroundColor: swatch.value }}
                    aria-label={swatch.name}
                    onClick={() => {
                      setDrawColor(swatch.value)
                      setEraser(false)
                    }}
                  />
                ))}
              </div>

              <div className="studio-draw-actions">
                <button
                  type="button"
                  className={`btn btn-ghost btn-sm ${eraser ? 'on' : ''}`}
                  onClick={() => setEraser((e) => !e)}
                >
                  Eraser
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={undoDraw}
                  disabled={drawSteps === 0}
                >
                  Undo
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={clearDraw}
                  disabled={!hasInk}
                >
                  Clear
                </button>
                {(characters.length > 0 || shot.actors.length > 0) && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setDrawing(false)}
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary btn-sm studio-put-btn"
                  disabled={!hasInk || savingDraw}
                  onClick={() => void finishDrawing()}
                >
                  {savingDraw ? 'Adding…' : '✓ Put on stage'}
                </button>
              </div>
            </div>
          )}

          {/* The words sit right under the stage, in the page itself: the tab order,
              the screen reader and the eye all meet them before the action buttons. */}
          {naming && (
            <div className="name-prompt" role="group" aria-label="Give her a name">
              <span>What is her name?</span>
              <input
                value={naming.value}
                aria-label="Her name"
                maxLength={24}
                autoFocus
                onChange={(event) => setNaming({ ...naming, value: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter') return
                  const name = naming.value.trim()
                  if (name) onRenameCharacter(naming.id, name)
                  setNaming(null)
                }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => {
                  const name = naming.value.trim()
                  if (name) onRenameCharacter(naming.id, name)
                  setNaming(null)
                }}
              >
                Save name
              </button>
            </div>
          )}

          <section className="studio-panel studio-words-panel" aria-label="Words and story">
            <h3>Words &amp; Story</h3>
            <div className="studio-speaker-pills" role="group" aria-label="Who is talking">
              {talkers.map((actor) => (
                <button
                  key={actor.id}
                  type="button"
                  className={`pill-btn ${effectiveSpeaker === actor.id ? 'on' : ''}`}
                  aria-pressed={effectiveSpeaker === actor.id}
                  onClick={() => setSpeakerId(actor.id)}
                >
                  💬 {nameOf(actor.id)}
                </button>
              ))}
              <button
                type="button"
                className={`pill-btn ${effectiveSpeaker === null ? 'on' : ''}`}
                aria-pressed={effectiveSpeaker === null}
                onClick={() => setSpeakerId(null)}
              >
                📖 Story
              </button>
            </div>
            <AutoTextarea
              id="studio-words-input"
              className="studio-words-input"
              rows={2}
              aria-label="What is said in this scene"
              value={activeText}
              placeholder={
                effectiveSpeaker
                  ? `What does ${nameOf(effectiveSpeaker)} say?`
                  : 'Write what happens in this scene…'
              }
              onChange={(event) => setSpeakerWords(event.target.value)}
            />
          </section>

          {!drawing && (
            <div className="studio-stage-controls">
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setDrawing(true)}
              >
                ✏️ Draw
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                aria-pressed={playing}
                onClick={() => setPlaying((p) => !p)}
              >
                {playing ? 'Pause motion' : '▶ Move'}
              </button>
              {shot.actors.length > 1 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => change(setAllMotions(cartoon, shot.id, 'dance'))}
                >
                  ♪ Everyone dance
                </button>
              )}
              {selected && (
                <div className="studio-actor-bar" role="group" aria-label={`${nameOf(selected.id)} tools`}>
                  {selected.kind !== 'prop' && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => {
                        setSpeakerId(selected.id)
                        document.getElementById('studio-words-input')?.focus()
                      }}
                    >
                      💬 Talk
                    </button>
                  )}
                  <button
                    type="button"
                    className={`btn btn-ghost btn-sm ${ring === 'size' ? 'on' : ''}`}
                    aria-pressed={ring === 'size'}
                    onClick={() => setRing(ring === 'size' ? null : 'size')}
                  >
                    ⤢ Size
                  </button>
                  {ring === 'size' && (
                    <span className="studio-size-inline">
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label="Smaller"
                        onClick={() =>
                          change(
                            moveActor(cartoon, shot.id, selected.id, { scale: selected.scale - 0.08 }),
                          )
                        }
                      >
                        −
                      </button>
                      <span>{Math.round(selected.scale * 100)}%</span>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        aria-label="Bigger"
                        onClick={() =>
                          change(
                            moveActor(cartoon, shot.id, selected.id, { scale: selected.scale + 0.08 }),
                          )
                        }
                      >
                        +
                      </button>
                    </span>
                  )}
                  {selected.kind !== 'prop' && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      aria-label={`Turn ${nameOf(selected.id)} around`}
                      onClick={() =>
                        change(
                          moveActor(cartoon, shot.id, selected.id, {
                            facing: selected.facing === 1 ? -1 : 1,
                          }),
                        )
                      }
                    >
                      ⇄ Turn
                    </button>
                  )}
                  {selected.kind !== 'prop' && (
                    <a className="btn btn-ghost btn-sm" href={`#/animate/${selected.characterId}`}>
                      🦴 Joints
                    </a>
                  )}
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    aria-label={`Take ${nameOf(selected.id)} off the stage`}
                    onClick={() => {
                      change(removeActor(cartoon, shot.id, selected.id))
                      setSelectedId(null)
                      setRing(null)
                    }}
                  >
                    ✕ Bye
                  </button>
                </div>
              )}
            </div>
          )}

          <ShotStrip
            cartoon={cartoon}
            characters={characters}
            props={props}
            backdrops={backdrops}
            activeId={shot.id}
            menuFor={menuFor}
            onMenu={setMenuFor}
            onPick={(id) => {
              setShotId(id)
              setSelectedId(null)
              setRing(null)
            }}
            onCopy={() => {
              const { cartoon: next, index } = duplicateShot(cartoon, shot.id)
              change(next)
              setShotId(next.shots[index].id)
              setSelectedId(null)
            }}
            onAdd={() => {
              const { cartoon: next, index } = addShot(cartoon, shotIndex, shot.background)
              change(next)
              setShotId(next.shots[index].id)
              setSelectedId(null)
            }}
            onMove={(id, direction) => change(moveShot(cartoon, id, direction))}
            onRemove={(id) => {
              const next = removeShot(cartoon, id)
              change(next)
              if (id === shot.id) setShotId(next.shots[0]?.id ?? '')
            }}
            onActorDrop={(actorId, fromShotId, toShotId) =>
              change(moveActorToShot(cartoon, fromShotId, actorId, toShotId))
            }
          />
        </div>

        <aside className="studio-rail" aria-label="Studio controls">
          {selected && selected.kind !== 'prop' && (
            <section className="studio-panel">
              <h3>What {nameOf(selected.id)} does</h3>
              <div className="studio-chip-row" role="group" aria-label={`${nameOf(selected.id)} motion`}>
                {MOTIONS.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    className={`pill-btn ${!selected.moveId && selected.motion === item.name ? 'on' : ''}`}
                    title={item.hint}
                    onClick={() =>
                      change(
                        setActorMotion(cartoon, shot.id, selected.id, {
                          motion: item.name,
                          moveId: undefined,
                        }),
                      )
                    }
                  >
                    {item.label}
                  </button>
                ))}
                {moves.map((move) => (
                  <button
                    key={move.id}
                    type="button"
                    className={`pill-btn ${selected.moveId === move.id ? 'on' : ''}`}
                    title={moveHint(move)}
                    onClick={() =>
                      change(setActorMotion(cartoon, shot.id, selected.id, { moveId: move.id }))
                    }
                  >
                    ✦ {move.name || 'My move'}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="studio-panel">
            <div className="studio-panel-head">
              <h3>Cast &amp; Things</h3>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setDrawKind('person')
                  setDrawing(true)
                }}
              >
                ＋ Draw
              </button>
            </div>
            {characters.length === 0 && props.length === 0 ? (
              <p className="hint">Draw on the whitebox to make your first character.</p>
            ) : (
              <div className="studio-cast-grid">
                {characters.map((character, index) => {
                  const url = pictureUrl(character)
                  const label = characterLabel(character, index)
                  return (
                    <button
                      key={character.id}
                      type="button"
                      className="tray-chip"
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData(DRAG_TYPE, character.id)
                        event.dataTransfer.effectAllowed = 'copy'
                        setCarrying(character.id)
                      }}
                      onDragEnd={() => {
                        setCarrying(null)
                        setIncoming(null)
                      }}
                      onClick={() => dropActor(character.id)}
                    >
                      {url ? (
                        <img src={url} alt="" />
                      ) : (
                        <span className="cast-initial">{label.slice(0, 1)}</span>
                      )}
                      <span>{label}</span>
                    </button>
                  )
                })}
                {props.map((prop) => {
                  const url = pictureUrl(prop)
                  return (
                    <button
                      key={prop.id}
                      type="button"
                      className="tray-chip thing-chip"
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.setData(DRAG_TYPE, prop.id)
                        event.dataTransfer.effectAllowed = 'copy'
                        setCarrying(prop.id)
                      }}
                      onDragEnd={() => {
                        setCarrying(null)
                        setIncoming(null)
                      }}
                      onClick={() => dropActor(prop.id, undefined, undefined, 'prop')}
                    >
                      {url ? (
                        <img src={url} alt="" />
                      ) : (
                        <span className="cast-initial">{prop.name.slice(0, 1)}</span>
                      )}
                      <span>{prop.name}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          <section className="studio-panel">
            <div className="studio-panel-head">
              <h3>Places</h3>
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setDrawKind('place')
                  setDrawing(true)
                }}
              >
                ＋ Draw place
              </button>
            </div>
            <div className="studio-chip-row">
              {BACKGROUNDS.map((bg) => (
                <button
                  key={bg.name}
                  type="button"
                  className={`bg-chip ${!shot.backdropId && shot.background === bg.name ? 'on' : ''}`}
                  style={{ background: bg.css, color: bg.ink }}
                  onClick={() =>
                    change(updateShot(cartoon, shot.id, { background: bg.name, backdropId: undefined }))
                  }
                >
                  {bg.label}
                </button>
              ))}
              {backdrops.map((bd) => (
                <BackdropChip
                  key={bd.id}
                  backdrop={bd}
                  active={shot.backdropId === bd.id}
                  onPick={() => change(updateShot(cartoon, shot.id, { backdropId: bd.id }))}
                />
              ))}
            </div>
          </section>

          <section className="studio-panel studio-footer-panel">
            <label className="studio-hold-label">
              <span>Scene length: {(shot.holdMs / 1000).toFixed(1)}s</span>
              <input
                type="range"
                min={MIN_HOLD_MS}
                max={MAX_HOLD_MS}
                step={200}
                value={shot.holdMs}
                onChange={(event) =>
                  change(updateShot(cartoon, shot.id, { holdMs: Number(event.target.value) }))
                }
              />
            </label>
            <div className="studio-footer-actions">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  const res = keepScene(cartoon, shot.id, suggested)
                  if (res.scene) {
                    onKeepScene(res.scene)
                    setKeepNote('Scene kept!')
                  } else if (res.reason) {
                    setKeepNote(res.reason)
                  }
                  window.setTimeout(() => setKeepNote(null), 2000)
                }}
              >
                {keepNote ?? 'Keep scene'}
              </button>
              <button type="button" className="btn btn-ghost btn-sm" onClick={onNewCartoon}>
                ＋ New cartoon
              </button>
            </div>
          </section>
        </aside>
      </div>
    </div>
  )
}

function BackdropChip({
  backdrop,
  active,
  onPick,
}: {
  backdrop: Backdrop
  active: boolean
  onPick: () => void
}) {
  const url = blobUrl(backdrop.image)
  return (
    <button
      type="button"
      className={`bg-chip drawn ${active ? 'on' : ''}`}
      onClick={onPick}
      title={backdrop.name}
    >
      {url ? <img src={url} alt={backdrop.name} /> : <span>{backdrop.name}</span>}
    </button>
  )
}
