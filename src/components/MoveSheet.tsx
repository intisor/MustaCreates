import { useEffect, useRef, useState } from 'react'
import type { Move, MoveStep, MotionName } from '../lib/motions'
import { MAX_STEPS, MOTIONS, motionByName, moveHint, moveLength, poseAt } from '../lib/motions'

type Props = {
  move: Move | null
  onClose: () => void
  onSave: (move: Move) => void
}

const PREVIEW = 200

/**
 * Draws a stand-in figure under a pose.
 *
 * The real stage paints her actual drawing through a fitted skeleton. A move sheet
 * has no drawing to work from, and asking for one would put a wall in front of the
 * simplest possible thing ("make her hop"). So the preview is a plain figure moved by
 * the very same `poseAt` numbers: whole-drawing motions (bob, spin, float, grow,
 * shiver…) read honestly, and the four bone motions read as a lean, which is enough
 * to tell them apart. The honest preview is the stage, one tap away.
 */
function paintFigure(ctx: CanvasRenderingContext2D, size: number, motion: MotionName, ms: number) {
  const pose = poseAt(motion, ms / 1000)
  ctx.clearRect(0, 0, size, size)
  ctx.fillStyle = '#fbf5ea'
  ctx.fillRect(0, 0, size, size)

  ctx.save()
  ctx.translate(size * (0.5 + pose.dx), size * (0.9 + pose.dy))
  ctx.scale(pose.flip * pose.squash, pose.squash)
  const unit = size / 200
  ctx.strokeStyle = '#2b2438'
  ctx.fillStyle = '#2b2438'
  ctx.lineWidth = 9 * unit
  ctx.lineCap = 'round'

  ctx.beginPath()
  ctx.arc(0, -150 * unit, 20 * unit, 0, Math.PI * 2)
  ctx.fill()

  ctx.beginPath()
  ctx.moveTo(0, -126 * unit)
  ctx.lineTo(0, -62 * unit)
  ctx.moveTo(0, -112 * unit)
  ctx.lineTo(-26 * unit, -84 * unit)
  ctx.moveTo(0, -112 * unit)
  ctx.lineTo(26 * unit, -84 * unit)
  ctx.moveTo(0, -62 * unit)
  ctx.lineTo(-20 * unit, 0)
  ctx.moveTo(0, -62 * unit)
  ctx.lineTo(20 * unit, 0)
  ctx.stroke()

  // Bone motions angle the arms; drawing them separately is what makes a wave
  // readable as a wave rather than as another bob.
  ctx.beginPath()
  ctx.moveTo(0, -112 * unit)
  ctx.lineTo(Math.sin((pose.angles.armR ?? 0) * (Math.PI / 180)) * 40 * unit, -84 * unit)
  ctx.stroke()
  ctx.restore()
}

export default function MoveSheet({ move, onClose, onSave }: Props) {
  const [name, setName] = useState(move?.name ?? '')
  const [steps, setSteps] = useState<MoveStep[]>(
    move?.steps ?? [{ motion: 'bob', beats: 2 }],
  )
  const [beatMs, setBeatMs] = useState(move?.beatMs ?? 520)
  const [playing, setPlaying] = useState(true)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const clock = useRef(0)

  const draft: Move = {
    id: move?.id ?? 'draft',
    name,
    steps,
    beatMs,
    createdAt: move?.createdAt ?? Date.now(),
    updatedAt: Date.now(),
  }
  const total = moveLength(draft)
  const lengthSeconds = (total / 1000).toFixed(1)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return

    let frame = 0
    let last = performance.now()
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (playing) clock.current += Math.min(0.08, Math.max(0, (now - last) / 1000))
      last = now

      // Resolve the step here the same way the stage does, so the preview is honest.
      const span = total || 1000
      const at = (((clock.current * 1000) % span) + span) % span
      let walked = 0
      let motion = steps[0]?.motion ?? 'idle'
      let elapsed = at
      for (const step of steps) {
        const width = step.beats * beatMs
        if (at < walked + width) {
          motion = step.motion
          elapsed = at - walked
          break
        }
        walked += width
      }

      paintFigure(context, canvas.width, motion, elapsed)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [playing, steps, beatMs, total])

  const add = (motion: MotionName) => {
    setSteps((previous) => {
      const last = previous[previous.length - 1]
      if (last && last.motion === motion) {
        return [...previous.slice(0, -1), { ...last, beats: last.beats + 1 }]
      }
      if (previous.length >= MAX_STEPS) return previous
      return [...previous, { motion, beats: 1 }]
    })
  }

  const back = () => {
    setSteps((previous) => {
      const last = previous[previous.length - 1]
      if (!last) return previous
      if (last.beats > 1) return [...previous.slice(0, -1), { ...last, beats: last.beats - 1 }]
      if (previous.length === 1) return previous
      return previous.slice(0, -1)
    })
  }

  const save = () => {
    onSave({
      ...draft,
      id: move?.id ?? crypto.randomUUID(),
      name: name.trim() || moveHint(draft),
    })
    onClose()
  }

  return (
    <div className="sheet-layer" role="dialog" aria-modal="true" aria-label="A move she made up">
      <div className="sheet">
        <div className="sheet-head">
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
          <strong>{move ? 'Edit this move' : 'A new move'}</strong>
          <button className="btn btn-primary btn-sm" onClick={save}>
            Save
          </button>
        </div>

        <div className="sheet-body">
          <div className="move-preview">
            <canvas
              ref={canvasRef}
              width={PREVIEW}
              height={PREVIEW}
              aria-label="A preview of the move"
            />
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setPlaying((was) => !was)}
            >
              {playing ? '⏸ Pause' : '▶ Play'}
            </button>
          </div>

          <p className="hint">
            Tap motions in order. They play one after another, like a flip book.
          </p>

          <div className="move-line" aria-label="The steps of this move">
            {steps.map((step, index) => (
              <span key={`${step.motion}-${index}`} className="move-bit">
                {motionByName(step.motion).label}
                {step.beats > 1 && <em>×{step.beats}</em>}
              </span>
            ))}
            <span className="move-length">{lengthSeconds}s</span>
          </div>

          <div className="motion-row" role="group" aria-label="Add a motion">
            {MOTIONS.map((motion) => (
              <button
                key={motion.name}
                type="button"
                className="motion-btn"
                title={motion.hint}
                onClick={() => add(motion.name)}
              >
                <strong>{motion.label}</strong>
              </button>
            ))}
          </div>

          <div className="move-actions">
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={back}
              disabled={steps.length === 1 && steps[0].beats === 1}
            >
              ↩ Take one back
            </button>
            <span className="hint">{steps.length} of {MAX_STEPS} steps</span>
          </div>

          <label className="field">
            <span>How fast?</span>
            <input
              type="range"
              min={220}
              max={1400}
              step={20}
              value={beatMs}
              onChange={(event) => setBeatMs(Number(event.target.value))}
              aria-label="How fast the move plays"
            />
          </label>

          <label className="field">
            <span>What is this move called?</span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={moveHint(draft)}
              autoFocus
            />
          </label>

          <p className="hint">
            Bob, Float, Sway, Spin, Shiver, Pop and Grow work on anything she draws. Walk,
            Run, Jump, Wave, Dance and Idle need a figure with bones.
          </p>
        </div>
      </div>
    </div>
  )
}
