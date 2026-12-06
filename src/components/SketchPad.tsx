import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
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

const SIZE = 720
const UNDO_STEPS = 15

type Props = {
  name: string
  onClose: () => void
  onSave: (blob: Blob) => void
}

export default function SketchPad({ name, onClose, onSave }: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The pointer that owns the open stroke. A second finger or a resting palm
  // must not be able to join it, end it, or add its own undo step.
  const stroke = useRef<{ pointer: number; at: Point; width: number } | null>(null)
  const history = useRef<string[]>([])
  const undoRun = useRef(0)
  const [steps, setSteps] = useState(0)
  const [color, setColor] = useState(SKETCH_COLORS[0].value)
  const [size, setSize] = useState(SKETCH_SIZES[1].value)
  const [eraser, setEraser] = useState(false)
  const [hasInk, setHasInk] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const context = () => canvasRef.current?.getContext('2d') ?? null

  useEffect(() => {
    context()?.clearRect(0, 0, SIZE, SIZE)
  }, [])

  const pointOf = (event: ReactPointerEvent<HTMLCanvasElement>): Point => {
    const rect = event.currentTarget.getBoundingClientRect()
    return {
      x: ((event.clientX - rect.left) / rect.width) * SIZE,
      y: ((event.clientY - rect.top) / rect.height) * SIZE,
    }
  }

  const stamp = (at: Point, width: number) => {
    const ctx = context()
    if (!ctx) return
    // The canvas starts transparent and the paper look comes from CSS,
    // so erasing simply clears pixels instead of painting white.
    ctx.globalCompositeOperation = eraser ? 'destination-out' : 'source-over'
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(at.x, at.y, Math.max(0.5, width / 2), 0, Math.PI * 2)
    ctx.fill()
  }

  const remember = () => {
    const canvas = canvasRef.current
    if (!canvas) return
    undoRun.current += 1 // an undo still waiting on its image is now out of date
    history.current.push(canvas.toDataURL())
    if (history.current.length > UNDO_STEPS) history.current.shift()
    setSteps(history.current.length)
  }

  const refreshInk = () => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return setHasInk(false)
    const image = ctx.getImageData(0, 0, SIZE, SIZE)
    setHasInk(contentBounds({ data: image.data, width: SIZE, height: SIZE }) !== null)
  }

  const start = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    if (stroke.current) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    remember()
    const at = pointOf(event)
    const width = penWidth(size, pressureOf(event.pointerType, event.pressure))
    stroke.current = { pointer: event.pointerId, at, width }
    stamp(at, width)
  }

  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const current = stroke.current
    if (!current || current.pointer !== event.pointerId) return
    const next = pointOf(event)
    const width = penWidth(size, pressureOf(event.pointerType, event.pressure))
    // Thick pens need fewer dabs, which keeps a big stroke light on the phone.
    const spacing = Math.max(1, Math.min(3, Math.min(current.width, width) / 6))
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
  }

  const undo = async () => {
    const run = ++undoRun.current
    const previous = history.current.pop()
    setSteps(history.current.length)
    const ctx = context()
    if (!ctx) return
    let image: HTMLImageElement | null = null
    if (previous) {
      image = new Image()
      image.src = previous
      try {
        await image.decode()
      } catch {
        return
      }
    }
    // A newer undo, or a stroke started while this image decoded, has taken over.
    if (run !== undoRun.current) return
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, SIZE, SIZE)
    if (image) ctx.drawImage(image, 0, 0)
    refreshInk()
  }

  const clear = () => {
    remember()
    context()?.clearRect(0, 0, SIZE, SIZE)
    setHasInk(false)
  }

  const save = async () => {
    const canvas = canvasRef.current
    if (!canvas) return
    setBusy(true)
    setError('')
    try {
      const blob = await canvasToSticker(canvas)
      if (!blob) setError('Draw something first')
      else onSave(blob)
    } catch {
      setError('That drawing could not be saved. Try again?')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sheet-layer sketch-layer" role="dialog" aria-modal="true" aria-label="Sketch pad">
      <div className="sheet">
        <div className="sheet-head">
          <button className="icon-btn" onClick={onClose} aria-label="Close sketch pad">
            ✕
          </button>
          <strong>{name.trim() ? `Draw ${name.trim()}` : 'Draw a character'}</strong>
          <button className="btn btn-primary btn-sm" onClick={() => void save()} disabled={busy || !hasInk}>
            {busy ? 'Saving…' : 'Use this drawing'}
          </button>
        </div>

        <div className="sheet-body sketch-body">
          <div className="sketch-stage">
            <canvas
              ref={canvasRef}
              className="sketch-canvas"
              width={SIZE}
              height={SIZE}
              aria-label="Drawing area"
              onPointerDown={start}
              onPointerMove={move}
              onPointerUp={end}
              onPointerCancel={end}
            />
          </div>

          <div className="sketch-tools">
            <div className="swatch-grid" role="group" aria-label="Ink colour">
              {SKETCH_COLORS.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`swatch ${!eraser && color === option.value ? 'on' : ''}`}
                  style={{ background: option.value }}
                  title={option.name}
                  aria-label={`Ink ${option.name}`}
                  aria-pressed={!eraser && color === option.value}
                  onClick={() => {
                    setColor(option.value)
                    setEraser(false)
                  }}
                />
              ))}
            </div>

            <div className="sketch-row" role="group" aria-label="Pen size">
              {SKETCH_SIZES.map((option) => (
                <button
                  key={option.value}
                  type="button"
                  className={`size-btn ${size === option.value ? 'on' : ''}`}
                  aria-label={`Pen size ${option.name}`}
                  aria-pressed={size === option.value}
                  onClick={() => setSize(option.value)}
                >
                  <span style={{ width: option.value / 2 + 2, height: option.value / 2 + 2 }} />
                </button>
              ))}
            </div>

            <div className="sketch-row">
              <button
                type="button"
                className={`btn btn-ghost btn-sm ${eraser ? 'on' : ''}`}
                aria-pressed={eraser}
                onClick={() => setEraser(!eraser)}
              >
                Eraser
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => void undo()}
                disabled={steps === 0}
              >
                Undo
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={clear}
                disabled={!hasInk}
              >
                Clear
              </button>
            </div>
          </div>

          {error && <p className="error">{error}</p>}
          <p className="hint">
            Draw with a finger, a stylus or the mouse. Press harder with a pen for a bolder line — the
            paper comes off automatically.
          </p>
        </div>
      </div>
    </div>
  )
}
