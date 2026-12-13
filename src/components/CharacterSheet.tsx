import { useEffect, useState } from 'react'
import type { Character } from '../types'
import { blobUrl } from '../lib/blobUrl'
import { navigate } from '../lib/router'
import { makeSticker } from '../lib/image'
import { pickName } from '../lib/names'
import SketchPad from './SketchPad'

type Props = {
  character: Character | null
  onClose: () => void
  onSave: (character: Character) => void
  onDelete: (id: string) => void
}

type Origin = { blob: Blob; kind: 'photo' | 'drawing' }

const DEFAULT_THRESHOLD = 0.7
const PHOTO_ERROR = "That photo didn't work. Try another one."

/**
 * A friendly name when she skips the name box, so nothing is ever "Unnamed".
 * The deck lives in `lib/names.ts` because the cast grid needs it too.
 */

export default function CharacterSheet({ character, onClose, onSave, onDelete }: Props) {
  const [name, setName] = useState(character?.name ?? '')
  const [age, setAge] = useState(character?.age ?? '')
  const [powers, setPowers] = useState(character?.powers ?? '')
  const [fear, setFear] = useState(character?.fear ?? '')
  const [notes, setNotes] = useState(character?.notes ?? '')
  const [sprite, setSprite] = useState<Blob | null>(character?.sprite ?? null)
  // The picture this character already had, so a new one can drop its old bones.
  const [originalSprite] = useState(character?.sprite ?? null)
  // Details stay folded away so a new character is two taps, not a form.
  const [details, setDetails] = useState(Boolean(character?.age || character?.powers || character?.fear || character?.notes))
  // Only a freshly picked photo can be re-cut; a drawing is already transparent.
  const [origin, setOrigin] = useState<Origin | null>(null)
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD)
  const [applied, setApplied] = useState(DEFAULT_THRESHOLD)
  const [drawing, setDrawing] = useState(false)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState('')
  const preview = blobUrl(sprite)

  useEffect(() => {
    if (origin?.kind !== 'photo') return
    if (Math.abs(applied - threshold) < 0.002) return
    const handle = window.setTimeout(async () => {
      setWorking(true)
      try {
        setSprite(await makeSticker(origin.blob, threshold))
        setApplied(threshold)
        setError('')
      } catch {
        setError(PHOTO_ERROR)
      } finally {
        setWorking(false)
      }
    }, 240)
    return () => window.clearTimeout(handle)
  }, [origin, threshold, applied])

  const choosePhoto = async (file: File | undefined) => {
    if (!file) return
    setError('')
    setWorking(true)
    try {
      const next = await makeSticker(file, threshold)
      setOrigin({ blob: file, kind: 'photo' })
      setApplied(threshold)
      setSprite(next)
    } catch {
      setError(PHOTO_ERROR)
    } finally {
      setWorking(false)
    }
  }

  const useDrawing = (blob: Blob) => {
    setOrigin({ blob, kind: 'drawing' })
    setSprite(blob)
    setError('')
    setDrawing(false)
    // A drawing is already named or gets a friendly name, so Save is one tap.
    if (!name.trim()) setName(pickName([]))
  }

  const save = () => {
    const now = Date.now()
    // A new drawing (or a photo) has new proportions. Keeping the old skeleton
    // would bend limbs that are no longer there, so both the bones and the saved
    // pose go back to the Animator, which fits a fresh skeleton to the new ink.
    const pictureChanged = sprite !== originalSprite
    onSave({
      id: character?.id ?? crypto.randomUUID(),
      name: name.trim() || pickName([]),
      age: age.trim(),
      powers: powers.trim(),
      fear: fear.trim(),
      notes: notes.trim(),
      ...(character?.kind ? { kind: character.kind } : {}),
      sprite,
      rig: pictureChanged ? null : character?.rig ?? null,
      pose: pictureChanged ? null : character?.pose ?? null,
      createdAt: character?.createdAt ?? now,
      updatedAt: now,
    })
    onClose()
  }

  return (
    <>
      <div className="sheet-layer" role="dialog" aria-modal="true">
        <div className="sheet">
          <div className="sheet-head">
            <button className="icon-btn" onClick={onClose} aria-label="Close">
              ✕
            </button>
            <strong>{character ? 'Edit character' : 'New character'}</strong>
            <button className="btn btn-primary btn-sm" onClick={save}>
              Save
            </button>
          </div>

          <div className="sheet-body">
            <div className="sticker-stage">
              {preview ? (
                <img src={preview} alt="Character sticker" className="sticker-img" />
              ) : (
                <span className="sticker-empty">No drawing yet</span>
              )}
              {working && <div className="sticker-busy">Cutting out the paper…</div>}
            </div>

            <div className="art-actions">
              <button className="btn btn-primary" onClick={() => setDrawing(true)}>
                ✏ Draw it
              </button>
              <label className="btn btn-ghost upload-btn">
                {sprite ? 'Replace with a photo' : 'Use a photo'}
                <input
                  type="file"
                  accept="image/*"
                  hidden
                  onChange={(event) => {
                    void choosePhoto(event.target.files?.[0])
                    event.target.value = ''
                  }}
                />
              </label>
            </div>

            {character && (
              <button
                className="btn btn-ghost"
                onClick={() => {
                  onClose()
                  navigate(`#/animate/${character.id}`)
                }}
              >
                Make it move
              </button>
            )}

            {origin?.kind === 'photo' && (
              <label className="slider-row">
                <span>Paper cut-out</span>
                <input
                  type="range"
                  min={0.4}
                  max={0.95}
                  step={0.02}
                  value={threshold}
                  onChange={(event) => setThreshold(Number(event.target.value))}
                />
              </label>
            )}

            <p className="hint">
              {origin?.kind === 'photo'
                ? 'Slide right to keep more of the pencil lines, left for a cleaner cut-out with less paper and shadow.'
                : 'Draw in the sketch pad, or photograph a sketch on plain paper — the app lifts it off the paper.'}
            </p>

            {error && <p className="error">{error}</p>}

            <label className="field">
              <span>Name</span>
              <input value={name} onChange={(event) => setName(event.target.value)} placeholder="Zara" />
            </label>

            <button
              type="button"
              className="btn btn-ghost btn-sm details-toggle"
              aria-expanded={details}
              onClick={() => setDetails(!details)}
            >
              {details ? 'Hide the extra details' : '✨ More about them (optional)'}
            </button>

            {details && (
              <>
                <div className="field-row">
                  <label className="field">
                    <span>Age</span>
                    <input value={age} onChange={(event) => setAge(event.target.value)} placeholder="9" />
                  </label>
                  <label className="field">
                    <span>What scares them?</span>
                    <input value={fear} onChange={(event) => setFear(event.target.value)} placeholder="The dark" />
                  </label>
                </div>

                <label className="field">
                  <span>What can they do?</span>
                  <input
                    value={powers}
                    onChange={(event) => setPowers(event.target.value)}
                    placeholder="Ice boots, talks to birds"
                  />
                </label>

                <label className="field">
                  <span>Anything else?</span>
                  <textarea
                    value={notes}
                    onChange={(event) => setNotes(event.target.value)}
                    placeholder="Favourite word: kerfuffle."
                  />
                </label>
              </>
            )}

            {character && (
              <button
                className="btn btn-danger"
                onClick={() => {
                  onDelete(character.id)
                  onClose()
                }}
              >
                Delete this person
              </button>
            )}
          </div>
        </div>
      </div>

      {drawing && (
        <SketchPad name={name} onClose={() => setDrawing(false)} onSave={useDrawing} />
      )}
    </>
  )
}
