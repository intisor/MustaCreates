/**
 * Turning a box on the whiteboard into a thing she can keep.
 *
 * `whiteboard.ts` works in plain numbers: it finds the boxes. This file is the
 * canvas half — cropping a box out as a transparent sticker, and fitting a skeleton
 * to a person so she can move straight away without a "fit bones" step.
 */

import { poseRigOf } from './poseModel'
import { fitRig, type Mask, type Rig } from './rig'
import type { Box } from './whiteboard'

/** A sticker's breathing room, in source pixels, so the crop never clips a line. */
const PADDING = 12

export type Cutout = {
  blob: Blob
  /** The skeleton, when the drawing looked like somebody who can move. */
  rig: Rig | null
}

/** Reads a blob into a small alpha mask, the same measurement a saved sticker gets. */
export async function maskOfBlob(source: Blob, side = 160): Promise<Mask | null> {
  const bitmap = await createImageBitmap(source)
  const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  context.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const image = context.getImageData(0, 0, width, height)
  return { data: image.data, width, height }
}

/**
 * Crops one drawing out of the page, on a transparent background.
 *
 * Transparent, not white, because this becomes a sticker: it has to stand on any
 * background without carrying a rectangle of paper behind it.
 */
export async function cutOut(
  source: HTMLCanvasElement,
  box: Box,
  options: {
    rig?: boolean
    /** Her name for the drawing, so the console line says which one was read. */
    label?: string
    /** Called the moment the AI starts on this drawing, so the screen can say so. */
    onRead?: () => void
  } = {},
): Promise<Cutout | null> {
  const left = Math.max(0, box.left - PADDING)
  const top = Math.max(0, box.top - PADDING)
  const right = Math.min(source.width - 1, box.right + PADDING)
  const bottom = Math.min(source.height - 1, box.bottom + PADDING)
  const width = Math.max(1, right - left + 1)
  const height = Math.max(1, bottom - top + 1)

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  if (!context) return null
  context.drawImage(source, left, top, width, height, 0, 0, width, height)

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) return null

  // Every cut-out goes through the AI, whatever it turns out to be. The model looks
  // for a body; when it finds one its skeleton wins, and when it does not the shape
  // guess is still there. A shape with no readable body (a cape, a puddle) gets no
  // skeleton at all: she can still keep it, it just will not walk.
  const mask = await maskOfBlob(blob)
  const guess = mask ? fitRig(mask) : null
  options.onRead?.()
  const aiRig = await poseRigOf(blob, options.label ?? 'cut-out')
  const rig: Rig | null = options.rig ? aiRig ?? guess : null

  return { blob, rig }
}

/**
 * Turns a drawing into a whole-scene backdrop: a centre-cropped square on paper.
 *
 * Backdrops fill the stage, so they are square and opaque. The drawing is scaled to
 * cover the square rather than stretched, which keeps circles round.
 */
export async function squareBackdrop(source: HTMLCanvasElement, box: Box): Promise<Blob | null> {
  const size = 1024
  const left = Math.max(0, box.left - PADDING)
  const top = Math.max(0, box.top - PADDING)
  const width = Math.max(1, Math.min(source.width - left, box.right - box.left + 1 + PADDING * 2))
  const height = Math.max(1, Math.min(source.height - top, box.bottom - box.top + 1 + PADDING * 2))

  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) return null

  context.fillStyle = '#fbf6ec'
  context.fillRect(0, 0, size, size)
  const scale = Math.max(size / width, size / height)
  const drawWidth = width * scale
  const drawHeight = height * scale
  context.drawImage(
    source,
    left,
    top,
    width,
    height,
    (size - drawWidth) / 2,
    (size - drawHeight) / 2,
    drawWidth,
    drawHeight,
  )

  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
}
