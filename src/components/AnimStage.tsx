import { useEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react'
import { poseAt, type MotionName } from '../lib/motions'
import { JOINTS, buildMesh, solveRig, type Joint, type Mask, type Rig, type Vec } from '../lib/rig'
import { STAGE, canvasPoint, makeLayout, maskOfSprite, paintPose, type Layout } from './stage'

const PICK_RADIUS = 30

type Props = {
  sprite: Blob | null
  rig: Rig
  /** False for a drawing she has not given a skeleton yet. */
  hasBones: boolean
  motion: MotionName
  playing: boolean
  speed: number
  showBones: boolean
  onRig: (rig: Rig, commit: boolean) => void
  /** Hands the live layout back so "save this pose" can render it. */
  onLayout?: (layout: Layout | null) => void
  /** Reports the animation clock, so a saved pose matches the screen. */
  onClock?: (seconds: number) => void
}

export default function AnimStage({
  sprite,
  rig,
  hasBones,
  motion,
  playing,
  speed,
  showBones,
  onRig,
  onLayout,
  onClock,
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const layoutRef = useRef<Layout | null>(null)
  /** The drawing's ink, kept so a new skeleton rebuilds the mesh from it too. */
  const maskRef = useRef<Mask | null>(null)
  const dragRef = useRef<{ joint: Joint; draft: Rig } | null>(null)
  const clockRef = useRef(0)
  const live = useRef({ rig, hasBones, motion, playing, speed, showBones })
  live.current = { rig, hasBones, motion, playing, speed, showBones }
  const reportLayout = useRef(onLayout)
  reportLayout.current = onLayout
  const reportClock = useRef(onClock)
  reportClock.current = onClock

  useEffect(() => {
    let alive = true
    if (!sprite) {
      layoutRef.current = null
      reportLayout.current?.(null)
      return
    }
    void Promise.all([createImageBitmap(sprite), maskOfSprite(sprite).catch(() => null)])
      .then(([bitmap, mask]) => {
        if (!alive) {
          bitmap.close()
          return
        }
        maskRef.current = mask
        layoutRef.current = makeLayout(bitmap, live.current.rig, mask)
        reportLayout.current?.(layoutRef.current)
      })
      .catch(() => {
        layoutRef.current = null
        reportLayout.current?.(null)
      })
    return () => {
      alive = false
    }
  }, [sprite])

  // A new skeleton changes the mesh, so rebuild it in place; the bitmap and
  // box stay put, which keeps the drawing from jumping while she drags a dot.
  useEffect(() => {
    const layout = layoutRef.current
    if (!layout) return
    layout.rig = rig
    // Same ink map as before, so dragging a dot never makes the drawing grow a
    // hole or lose a limb.
    layout.mesh = buildMesh(rig, 9, 11, maskRef.current)
    reportLayout.current?.(layout)
  }, [rig])

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!context) return
    let frame = 0
    let last = performance.now()

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      const dt = Math.min(0.08, Math.max(0, (now - last) / 1000))
      last = now
      const state = live.current
      if (state.playing) clockRef.current += dt * state.speed
      reportClock.current?.(clockRef.current)
      const layout = layoutRef.current
      if (!layout) {
        context.setTransform(1, 0, 0, 1, 0, 0)
        context.clearRect(0, 0, STAGE, STAGE)
        return
      }
      paintPose(context, layout, poseAt(state.motion, clockRef.current), {
        useBones: state.hasBones,
        showBones: state.showBones && state.hasBones,
        active: dragRef.current?.joint ?? null,
      })
    }

    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  const pointOf = (event: ReactPointerEvent<HTMLCanvasElement>): Vec => {
    const rect = event.currentTarget.getBoundingClientRect()
    const scale = rect.width > 0 ? STAGE / rect.width : 1
    return { x: (event.clientX - rect.left) * scale, y: (event.clientY - rect.top) * scale }
  }

  const down = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const layout = layoutRef.current
    if (!layout || !live.current.showBones || !live.current.hasBones) return
    const posed = solveRig(live.current.rig, poseAt(live.current.motion, clockRef.current))
    const point = pointOf(event)
    let closest: Joint | null = null
    let best = PICK_RADIUS
    for (const joint of JOINTS) {
      const at = canvasPoint(layout, posed[joint])
      const distance = Math.hypot(at.x - point.x, at.y - point.y)
      if (distance <= best) {
        best = distance
        closest = joint
      }
    }
    if (!closest) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    dragRef.current = { joint: closest, draft: live.current.rig }
  }

  const move = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const layout = layoutRef.current
    const drag = dragRef.current
    if (!layout || !drag) return
    const point = pointOf(event)
    const clamp = (value: number) => Math.min(1, Math.max(0, value))
    const draft: Rig = { ...drag.draft }
    draft[drag.joint] = {
      x: clamp((point.x - layout.box.x) / layout.box.width),
      y: clamp((point.y - layout.box.y) / layout.box.height),
    }
    dragRef.current = { joint: drag.joint, draft }
    onRig(draft, false)
  }

  const up = () => {
    const drag = dragRef.current
    if (!drag) return
    dragRef.current = null
    onRig(drag.draft, true)
  }

  return (
    <canvas
      ref={canvasRef}
      className="anim-canvas"
      width={STAGE}
      height={STAGE}
      aria-label="Animation stage"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    />
  )
}
