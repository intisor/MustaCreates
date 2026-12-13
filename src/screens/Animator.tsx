import { useEffect, useRef, useState } from 'react'
import type { Character } from '../types'
import { blobUrl } from '../lib/blobUrl'
import { DEFAULT_RIG, fitRig, readRig, type Rig } from '../lib/rig'
import { poseRigOf } from '../lib/poseModel'
import { MOTIONS, motionByName, motionsFor, poseAt, type MotionName } from '../lib/motions'
import AnimStage from '../components/AnimStage'
import { maskOfSprite, poseToPng, type Layout } from '../components/stage'

type Props = {
  characters: Character[]
  selectedId: string | null
  onSelect: (id: string) => void
  onRig: (id: string, rig: Rig) => void
  onPose: (id: string, pose: Blob) => void
}

const SPEEDS = [0.5, 1, 1.5]

export default function Animator({ characters, selectedId, onSelect, onRig, onPose }: Props) {
  const character = characters.find((item) => item.id === selectedId) ?? characters[0] ?? null
  // A saved rig is the only thing that makes bone motions possible.
  const [hasBones, setHasBones] = useState(() => Boolean(readRig(character?.rig)))
  const [rig, setRig] = useState<Rig>(() => readRig(character?.rig) ?? DEFAULT_RIG)
  const [motion, setMotion] = useState<MotionName>('bob')
  const [playing, setPlaying] = useState(true)
  const [speed, setSpeed] = useState(1)
  const [showBones, setShowBones] = useState(true)
  const [fitting, setFitting] = useState(false)
  const [savingPose, setSavingPose] = useState(false)
  const [note, setNote] = useState('')
  const layoutRef = useRef<Layout | null>(null)
  const clockRef = useRef(0)
  const characterId = character?.id ?? null

  useEffect(() => {
    const saved = readRig(character?.rig)
    setNote('')
    if (saved) {
      setRig(saved)
      setHasBones(true)
      setMotion((current) => current)
      return
    }
    if (!character?.sprite) {
      setRig(DEFAULT_RIG)
      setHasBones(false)
      return
    }
    // No skeleton saved yet: look at the drawing and fit one in memory, so the
    // first motion already bends the right shape without another tap. Nothing
    // is written until she drags a dot or taps "Fit bones".
    let alive = true
    setRig(DEFAULT_RIG)
    setHasBones(false)
    void Promise.all([poseRigOf(character.sprite, character.name), maskOfSprite(character.sprite)])
      .then(([aiRig, mask]) => {
        if (!alive) return
        const fitted = aiRig ?? fitRig(mask)
        // A crown or a cape has no readable body, so it stays whole-image only.
        setHasBones(Boolean(fitted))
        if (fitted) setRig(fitted)
        else setMotion((current) => (motionByName(current).kind === 'bones' ? 'bob' : current))
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
    // Only a different character replaces the bones; dragging keeps its own copy.
  }, [characterId])

  if (!character) {
    return (
      <section>
        <div className="section-head">
          <h1>Make it move</h1>
          <p>Pick a drawing, then make it walk, jump or dance.</p>
        </div>
        <div className="anim-empty">
          <span className="anim-empty-mark" aria-hidden="true">
            ✦
          </span>
          <p>No drawings yet. Make one, then come back and make it move.</p>
          <a className="btn btn-primary" href="#/cast">
            Make a character
          </a>
        </div>
      </section>
    )
  }

  const commitRig = (next: Rig, commit: boolean) => {
    setRig(next)
    if (commit) onRig(character.id, next)
  }

  /** Reads the drawing's shape and drops a skeleton onto it. */
  const fitBones = async () => {
    if (!character.sprite) return
    setFitting(true)
    setNote('')
    try {
      const [aiRig, mask] = await Promise.all([
        poseRigOf(character.sprite, character.name),
        maskOfSprite(character.sprite),
      ])
      const fitted = aiRig ?? fitRig(mask)
      if (!fitted) {
        // A cape or a crown has no body to bend. Rather than forcing a broken
        // skeleton, let her drag the default one into place if she wants to.
        setNote("I couldn't see a body shape there. Here are bones anyway — drag them onto it.")
        commitRig(DEFAULT_RIG, true)
        setHasBones(true)
        setMotion((current) => (motionByName(current).kind === 'bones' ? current : 'idle'))
        return
      }
      setHasBones(true)
      commitRig(fitted, true)
      setMotion((current) => (motionByName(current).kind === 'bones' ? current : 'idle'))
      setNote('Bones fitted. Drag any dot if it landed in the wrong place.')
    } catch {
      setNote("Couldn't fit bones. Try again?")
    } finally {
      setFitting(false)
    }
  }

  /** Freezes the current moment of animation into a picture for a story page. */
  const savePose = async () => {
    const layout = layoutRef.current
    if (!layout) return
    setSavingPose(true)
    setNote('')
    try {
      const pose = poseAt(motion, clockRef.current)
      const png = await poseToPng(layout, pose)
      onPose(character.id, png)
      setNote('Saved! This pose will show up in your stories and the PDF.')
    } catch {
      setNote("Couldn't save that pose. Try again?")
    } finally {
      setSavingPose(false)
    }
  }

  const available = motionsFor(hasBones)
  const whole = available.filter((item) => item.kind === 'whole')
  // While there is no skeleton the bones are drawn from the default figure,
  // so the bone motions stay usable and she can fit the rig properly.
  const boneMotions = MOTIONS.filter((item) => item.kind === 'bones')

  return (
    <section className="animator">
      <div className="section-head">
        <h1>Make it move</h1>
        <p>
          Every drawing can bob, float or spin. Add bones when you want it to walk, jump or dance.
        </p>
      </div>

      {characters.length > 1 && (
        <div className="anim-picker" role="group" aria-label="Character to animate">
          {characters.map((item) => {
            const url = blobUrl(item.sprite)
            return (
              <button
                key={item.id}
                type="button"
                className={`anim-chip ${item.id === character.id ? 'on' : ''}`}
                aria-pressed={item.id === character.id}
                onClick={() => onSelect(item.id)}
              >
                <span className="anim-chip-art">
                  {url ? <img src={url} alt="" /> : (item.name.trim() || '?').slice(0, 1)}
                </span>
                <span className="anim-chip-name">{item.name.trim() || 'Unnamed'}</span>
              </button>
            )
          })}
        </div>
      )}

      <div className="anim-body">
        <div className="anim-main">
      <div className="anim-stage">
        <AnimStage
          sprite={character.sprite}
          rig={rig}
          hasBones={hasBones}
          motion={motion}
          playing={playing}
          speed={speed}
          showBones={showBones}
          onRig={commitRig}
          onLayout={(layout) => {
            layoutRef.current = layout
          }}
          onClock={(seconds) => {
            clockRef.current = seconds
          }}
        />
        {!character.sprite && (
          <p className="anim-note">
            This one has no drawing yet. Draw it first.
          </p>
        )}
      </div>

        </div>

        {/* Sideways every control sits beside the stage, so nothing scrolls the page. */}
        <div className="anim-side">
      <div className="motion-group">
        <h3>Any drawing</h3>
        <div className="motion-row" role="group" aria-label="Whole-image motions">
          {whole.map((item) => (
            <button
              key={item.name}
              type="button"
              className={`motion-btn ${motion === item.name ? 'on' : ''}`}
              aria-pressed={motion === item.name}
              title={item.hint}
              onClick={() => setMotion(item.name)}
            >
              <strong>{item.label}</strong>
              <span>{item.hint}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="motion-group">
        <h3>With bones</h3>
        {hasBones ? (
          <div className="motion-row" role="group" aria-label="Bone motions">
            {boneMotions.map((item) => (
              <button
                key={item.name}
                type="button"
                className={`motion-btn ${motion === item.name ? 'on' : ''}`}
                aria-pressed={motion === item.name}
                title={item.hint}
                onClick={() => setMotion(item.name)}
              >
                <strong>{item.label}</strong>
                <span>{item.hint}</span>
              </button>
            ))}
          </div>
        ) : (
          <div className="bones-invite">
            <p className="hint">
              Walk, jump and dance need a skeleton. This drawing can bob, float and spin without one.
            </p>
            <button
              className="btn btn-ghost btn-sm fit-bones"
              onClick={() => void fitBones()}
              disabled={fitting || !character.sprite}
            >
              {fitting ? 'Looking at the drawing…' : '🦴 Try fitting bones anyway'}
            </button>
          </div>
        )}
      </div>

      <div className="anim-controls">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-pressed={playing}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? 'Pause' : 'Play'}
        </button>
        {hasBones && (
          <>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              aria-pressed={showBones}
              onClick={() => setShowBones(!showBones)}
            >
              Bones
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => commitRig(DEFAULT_RIG, true)}
            >
              Reset bones
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => void fitBones()}
              disabled={fitting}
            >
              Fit bones
            </button>
          </>
        )}
        <span className="anim-speed" role="group" aria-label="Speed">
          {SPEEDS.map((value) => (
            <button
              key={value}
              type="button"
              className={`anim-speed-btn ${speed === value ? 'on' : ''}`}
              aria-pressed={speed === value}
              onClick={() => setSpeed(value)}
            >
              {value}×
            </button>
          ))}
        </span>
      </div>

      <button
        className="btn btn-primary save-pose"
        onClick={() => void savePose()}
        disabled={savingPose || !character.sprite}
      >
        {savingPose ? 'Saving…' : '📸 Save this pose for a story'}
      </button>

      {note && <p className="hint">{note}</p>}

      <p className="hint">
        {motionByName(motion).label} — {motionByName(motion).hint}.{' '}
        {hasBones
          ? `The bones are saved with ${character.name.trim() || 'this character'}, so every new story keeps the same skeleton.`
          : `${character.name.trim() || 'This character'} moves as one piece until you add bones.`}{' '}
        {MOTIONS.length} motions in all.
      </p>
        </div>
      </div>
    </section>
  )
}
