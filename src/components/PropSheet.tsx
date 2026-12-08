import { useEffect, useState } from 'react'
import type { Prop } from '../types'
import { blobUrl } from '../lib/blobUrl'
import SketchPad from './SketchPad'

type Props = {
  prop: Prop | null
  onClose: () => void
  onSave: (prop: Prop) => void
}

/** A prop is a sticker with no opinions: draw it, name it, put it in a scene. */
export default function PropSheet({ prop, onClose, onSave }: Props) {
  const [name, setName] = useState(prop?.name ?? '')
  const [sprite, setSprite] = useState<Blob | null>(prop?.sprite ?? null)
  const [drawing, setDrawing] = useState(false)
  const preview = blobUrl(sprite)

  /** Making a prop is the common case, so a new one opens straight in the sketch pad. */
  useEffect(() => {
    if (!prop && !sprite) setDrawing(true)
    // Only on open: closing the pad must not reopen it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = () => {
    const now = Date.now()
    onSave({
      id: prop?.id ?? crypto.randomUUID(),
      name: name.trim() || 'My thing',
      sprite,
      createdAt: prop?.createdAt ?? now,
      updatedAt: now,
    })
    onClose()
  }

  return (
    <>
      {!drawing && (
        <div className="sheet-layer" role="dialog" aria-modal="true" aria-label="A thing in your world">
          <div className="sheet">
            <div className="sheet-head">
              <button className="icon-btn" onClick={onClose} aria-label="Close">
                ✕
              </button>
              <strong>{prop ? 'Edit this thing' : 'A new thing'}</strong>
              <button className="btn btn-primary btn-sm" onClick={save}>
                Save
              </button>
            </div>

            <div className="sheet-body">
              <div className="sticker-stage">
                {preview ? (
                  <img src={preview} alt="The thing you drew" className="sticker-img" />
                ) : (
                  <span className="sticker-empty">No drawing yet</span>
                )}
              </div>

              <div className="art-actions">
                <button className="btn btn-primary" onClick={() => setDrawing(true)}>
                  ✏ {sprite ? 'Draw it again' : 'Draw it'}
                </button>
              </div>

              <p className="hint">
                A tree, a rocket, a sandwich — anything that sits in a scene. Things never talk
                or walk; they are just there.
              </p>

              <label className="field">
                <span>What is it?</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="A tree"
                  autoFocus
                />
              </label>

              {!sprite && (
                <p className="hint">Tap “Draw it” to give your world a new thing.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {drawing && (
        <SketchPad
          name={name || 'A thing'}
          onClose={() => setDrawing(false)}
          onSave={(blob) => {
            setSprite(blob)
            setDrawing(false)
          }}
        />
      )}
    </>
  )
}
