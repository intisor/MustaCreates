import { contentBounds, cutPaper, type Bounds, type Pixels } from './pixels'

const PADDING = 10

function readPixels(canvas: HTMLCanvasElement): {
  context: CanvasRenderingContext2D
  image: ImageData
  pixels: Pixels
} | null {
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  const image = context.getImageData(0, 0, canvas.width, canvas.height)
  return {
    context,
    image,
    pixels: { data: image.data, width: canvas.width, height: canvas.height },
  }
}

/** Copies the visible box onto a padded canvas and encodes it as a PNG. */
async function cropToPng(canvas: HTMLCanvasElement, box: Bounds, padding = PADDING): Promise<Blob> {
  const output = document.createElement('canvas')
  output.width = box.width + padding * 2
  output.height = box.height + padding * 2
  const context = output.getContext('2d')
  if (!context) throw new Error('Canvas is not available')
  context.drawImage(canvas, box.x, box.y, box.width, box.height, padding, padding, box.width, box.height)

  const blob = await new Promise<Blob | null>((resolve) => output.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not make the sticker')
  return blob
}

/**
 * Turns a photo of a drawing into a transparent sticker.
 *
 * Everything runs locally on a canvas: we measure the ink and paper
 * brightness, then turn the paper transparent and trim the empty border.
 * No model download, so it works offline and stays light on the phone.
 */
export async function makeSticker(source: Blob, threshold: number): Promise<Blob> {
  const bitmap = await createImageBitmap(source)
  const maxSide = 1200
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const pen = canvas.getContext('2d')
  if (!pen) throw new Error('Canvas is not available')
  // Draw first: the pixels have to be read back after the photo is on the canvas.
  pen.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()

  const read = readPixels(canvas)
  if (!read) throw new Error('Canvas is not available')
  cutPaper(read.pixels, threshold)
  read.context.putImageData(read.image, 0, 0)

  const box = contentBounds(read.pixels) ?? { x: 0, y: 0, width, height }
  return cropToPng(canvas, box)
}

/**
 * Cuts the empty space around a drawing that is already transparent —
 * the sketch pad draws straight onto the canvas, so nothing needs cut out.
 * Returns null when the canvas is still blank.
 */
export async function canvasToSticker(canvas: HTMLCanvasElement, padding = PADDING): Promise<Blob | null> {
  const read = readPixels(canvas)
  if (!read) throw new Error('Canvas is not available')
  const box = contentBounds(read.pixels)
  if (!box) return null
  return cropToPng(canvas, box, padding)
}
