/**
 * Turning a story page into a picture she can send.
 *
 * Each page becomes one tall PNG with the star drawn big and the words underneath,
 * at phone-screen resolution. Shared through the normal share sheet, so on Android
 * it lands in WhatsApp, the gallery or Drive and actually shows a preview — which a
 * PDF on a shared phone does not.
 *
 * Canvas lives here, never in `lib/`, and the text layout uses the pure
 * `fitText` helper so the wrapping rules stay testable in Node.
 */

import type { Character, Project, StoryPage } from '../types'
import { pageStar } from '../lib/pages'
import { fitText } from '../lib/wrap'
import { storyTitle } from '../lib/title'

/** 1080x1440 is a 3:4 page: sharp on a phone, small enough to send. */
export const PAGE_PX = { width: 1080, height: 1440 }

const INK = '#1b1726'
const SOFT = '#4c4560'
const MUTE = '#8a83a0'
const PAPER = '#fdf8f0'
const CREAM = '#faf0e2'
const CORAL = '#ff6b45'
const LINE = '#ece1d3'

const FONT = '"Segoe UI", ui-rounded, system-ui, -apple-system, sans-serif'
const MARGIN = 88
const TOP = 150

type Sheet = { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D }

function newSheet(): Sheet {
  const canvas = document.createElement('canvas')
  canvas.width = PAGE_PX.width
  canvas.height = PAGE_PX.height
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas is not available')
  return { canvas, context }
}

function font(size: number, weight = 400): string {
  return `${weight} ${size}px ${FONT}`
}

async function toPng(canvas: HTMLCanvasElement): Promise<Blob> {
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
  if (!blob) throw new Error('Could not make the picture')
  return blob
}

/** Paper, the coral stripe, and a small wordmark along the bottom. */
function drawPaper(context: CanvasRenderingContext2D, left: string, right: string): void {
  const { width, height } = PAGE_PX
  context.fillStyle = PAPER
  context.fillRect(0, 0, width, height)
  context.fillStyle = CREAM
  context.fillRect(0, 0, width, 14)
  context.fillStyle = CORAL
  context.fillRect(0, 0, width, 10)

  context.fillStyle = MUTE
  context.font = font(26, 700)
  context.textAlign = 'left'
  context.fillText(left, MARGIN, height - 52)
  context.textAlign = 'right'
  context.fillText(right, width - MARGIN, height - 52)
  context.textAlign = 'left'
}

/** A soft white panel behind the drawing, so line art still stands out. */
function drawPanel(context: CanvasRenderingContext2D, top: number, height: number): void {
  const x = MARGIN - 24
  context.fillStyle = '#ffffff'
  context.beginPath()
  context.roundRect(x, top, PAGE_PX.width - x * 2, height, 34)
  context.fill()
  context.strokeStyle = LINE
  context.lineWidth = 2
  context.stroke()
}

/** Fits the drawing inside the panel without stretching it. */
function drawPicture(
  context: CanvasRenderingContext2D,
  bitmap: ImageBitmap,
  top: number,
  height: number,
): void {
  const x = MARGIN - 24
  const boxW = PAGE_PX.width - x * 2 - 56
  const boxH = height - 56
  const scale = Math.min(boxW / bitmap.width, boxH / bitmap.height)
  const width = bitmap.width * scale
  const drawn = bitmap.height * scale
  context.drawImage(
    bitmap,
    (PAGE_PX.width - width) / 2,
    top + (height - drawn) / 2,
    width,
    drawn,
  )
}

/** A big friendly letter, for a page that has no drawing yet. */
function drawLetter(context: CanvasRenderingContext2D, top: number, height: number, text: string): void {
  const letter = (text.trim()[0] ?? '?').toUpperCase()
  context.fillStyle = '#f1e7da'
  context.font = font(Math.min(180, height * 0.42), 800)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(letter, PAGE_PX.width / 2, top + height / 2)
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
}

function measurer(context: CanvasRenderingContext2D) {
  return (text: string, size: number): number => {
    context.font = font(size, 500)
    return context.measureText(text).width
  }
}

/** Story words under the picture, shrinking to fit rather than running off the page. */
function drawWords(
  context: CanvasRenderingContext2D,
  text: string,
  top: number,
  bottom: number,
  largest = 54,
): void {
  const width = PAGE_PX.width - MARGIN * 2
  const sizes = [largest, largest - 6, largest - 12, 48, 44, 40, 36, 32].filter(
    (size) => size <= largest,
  )
  const fitted = fitText(text, measurer(context), width, bottom - top, sizes)
  context.font = font(fitted.size, 500)
  context.fillStyle = INK
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
  let y = top + fitted.size
  for (const line of fitted.lines) {
    context.fillText(line, MARGIN, y)
    y += fitted.step
  }
}

function drawPageNumber(context: CanvasRenderingContext2D, number: number): void {
  const x = PAGE_PX.width - MARGIN + 2
  context.fillStyle = '#fff1ea'
  context.beginPath()
  context.arc(x, 86, 44, 0, Math.PI * 2)
  context.fill()
  context.fillStyle = CORAL
  context.font = font(38, 800)
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(String(number), x, 88)
  context.textAlign = 'left'
  context.textBaseline = 'alphabetic'
}

async function loadPicture(character: Character | undefined): Promise<ImageBitmap | null> {
  // A saved animation pose beats the flat drawing: that is the one she framed.
  const source = character?.pose ?? character?.sprite
  if (!source) return null
  try {
    return await createImageBitmap(source)
  } catch {
    return null
  }
}

/** Formats a page number as 01, 02 ... so the files sort in reading order. */
function pad(number: number): string {
  return String(number).padStart(2, '0')
}

export type PagePicture = { name: string; blob: Blob }

/**
 * Renders the cover plus one picture per story page.
 *
 * Names sort in reading order: `01-cover.png`, `02-page-1.png`, ...
 */
export async function exportPagePictures(
  project: Project,
  characters: Character[],
  author: string,
  /** Called after the cover and after each page, so the button can count up. */
  onProgress?: (done: number, total: number) => void,
): Promise<PagePicture[]> {
  const byId = new Map(characters.map((character) => [character.id, character]))
  const title = storyTitle(project)
  const authorName = author.trim() || 'Mustaeenah'
  const pictures: PagePicture[] = []
  const storyPages: StoryPage[] = project.pages.filter(
    (page) => page.text.trim() || page.cast.length > 0,
  )
  const total = storyPages.length + 1

  // Cover
  const coverCharacter =
    (project.coverCharacterId ? byId.get(project.coverCharacterId) : undefined) ?? characters[0]
  const cover = newSheet()
  drawPaper(cover.context, 'MustaCreates', title)
  const coverPicture = await loadPicture(coverCharacter)
  const coverHeight = 660
  drawPanel(cover.context, TOP, coverHeight)
  if (coverPicture) drawPicture(cover.context, coverPicture, TOP, coverHeight)
  else drawLetter(cover.context, TOP, coverHeight, title)

  const fittedTitle = fitText(
    title,
    measurer(cover.context),
    PAGE_PX.width - MARGIN * 2,
    300,
    [96, 84, 72, 60, 52],
  )
  cover.context.font = font(fittedTitle.size, 800)
  cover.context.fillStyle = INK
  cover.context.textAlign = 'center'
  let y = TOP + coverHeight + 66 + fittedTitle.size
  for (const line of fittedTitle.lines) {
    cover.context.fillText(line, PAGE_PX.width / 2, y)
    y += fittedTitle.step
  }
  cover.context.font = font(34, 500)
  cover.context.fillStyle = SOFT
  cover.context.fillText(`A story by ${authorName}`, PAGE_PX.width / 2, y + 30)
  cover.context.textAlign = 'left'

  pictures.push({ name: '01-cover.png', blob: await toPng(cover.canvas) })
  coverPicture?.close()
  onProgress?.(1, total)
  // Story pages
  for (const [index, page] of storyPages.entries()) {
    const sheet = newSheet()
    drawPaper(sheet.context, 'MustaCreates', title)

    const hasWords = page.text.trim().length > 0
    const starId = pageStar(page)
    const star = starId ? byId.get(starId) : undefined
    const bitmap = await loadPicture(star)

    if (bitmap) {
      // A page with a drawing is mostly picture; the words sit underneath.
      const panelHeight = hasWords ? 700 : 940
      drawPanel(sheet.context, TOP, panelHeight)
      drawPicture(sheet.context, bitmap, TOP, panelHeight)
      bitmap.close()
      if (hasWords) {
        drawWords(sheet.context, page.text, TOP + panelHeight + 64, PAGE_PX.height - 150)
      }
    } else if (hasWords) {
      // No drawing yet: let the words have the page instead of an empty panel.
      drawWords(sheet.context, page.text, TOP + 40, PAGE_PX.height - 170, 66)
    }

    drawPageNumber(sheet.context, index + 1)

    pictures.push({
      name: `${pad(index + 2)}-page-${index + 1}.png`,
      blob: await toPng(sheet.canvas),
    })
    onProgress?.(index + 2, total)
    // Let the phone paint the new count before the next canvas render blocks it.
    if (index + 2 < total) await new Promise((resolve) => setTimeout(resolve, 0))
  }

  return pictures
}
