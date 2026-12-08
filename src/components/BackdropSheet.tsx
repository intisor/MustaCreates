import { useEffect, useState } from 'react'
import type { Backdrop } from '../types'
import { blobUrl } from '../lib/blobUrl'
import SketchPad from './SketchPad'

type Props = {
  backdrop: Backdrop | null
  onClose: () => void
  onSave: (backdrop: Backdrop) => void
}

const SIZE = 1024

/**
 * Draws a place, not a sticker.
 *
 * A backdrop is the whole square, so the drawing is cropped to a square around its
 * centre rather than trimmed to its edges. Without that, a drawing of a wide sky
 * would be stretched to fill the stage and look wrong.
 */
async function squarePicture(blob: Blob): Promise<Blob | null> {
  const bitmap = await createImageBitmap(blob)
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = SIZE
  canvas.height = SIZE
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(
    bitmap,
    (bitmap.width - side) / 2,
    (bitmap.height - side) / 2,
    side,
    side,
    0,
    0,
    SIZE,
    SIZE,
  )
  bitmap.close()
  return new Promise((resolve) => canvas.toBlob((result) => resolve(result), 'image/png'))
}

export default function BackdropSheet({ backdrop, onClose, onSave }: Props) {
  const [name, setName] = useState(backdrop?.name ?? '')
  const [image, setImage] = useState<Blob | null>(backdrop?.image ?? null)
  const [drawing, setDrawing] = useState(false)
  const preview = blobUrl(image)

  useEffect(() => {
    if (!backdrop && !image) setDrawing(true)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const save = () => {
    const now = Date.now()
    onSave({
      id: backdrop?.id ?? crypto.randomUUID(),
      name: name.trim() || 'The wilds',
      image,
      createdAt: backdrop?.createdAt ?? now,
      updatedAt: now,
    })
    onClose()
  }

  return (
    <>
      {!drawing && (
        <div className="sheet-layer" role="dialog" aria-modal="true" aria-label="A place in your world">
          <div className="sheet">
            <div className="sheet-head">
              <button className="icon-btn" onClick={onClose} aria-label="Close">
                ✕
              </button>
              <strong>{backdrop ? 'Edit this place' : 'A new place'}</strong>
              <button className="btn btn-primary btn-sm" onClick={save}>
                Save
              </button>
            </div>

            <div className="sheet-body">
              <div className="sticker-stage backdrop-stage">
                {preview ? (
                  <img src={preview} alt="The place you drew" className="sticker-img" />
                ) : (
                  <span className="sticker-empty">No drawing yet</span>
                )}
              </div>

              <div className="art-actions">
                <button className="btn btn-primary" onClick={() => setDrawing(true)}>
                  ✏ {preview ? 'Draw it again' : 'Draw it'}
                </button>
              </div>

              <p className="hint">
                A whole place: a forest, a bedroom, the moon. It fills the back of every scene
                you use it in.
              </p>

              <label className="field">
                <span>What is this place called?</span>
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="The forest"
                  autoFocus
                />
              </label>
            </div>
          </div>
        </div>
      )}

      {drawing && (
        <SketchPad
          name={name || 'A place'}
          onClose={() => setDrawing(false)}
          onSave={(blob) => {
            void squarePicture(blob)
              .then((squared) => {
                if (squared) setImage(squared)
                setDrawing(false)
              })
              .catch(() => {
                setImage(blob)
                setDrawing(false)
              })
          }}
        />
      )}
    </>
  )
}
