import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
  type RGB,
} from 'pdf-lib'
import type { Character, Project } from '../types'
import { pageStar } from './pages'
import { storyTitle } from './title'
import { characterLabel } from './names'

const PAGE_W = 420
const PAGE_H = 595
const MARGIN = 44
const CONTENT_W = PAGE_W - MARGIN * 2

const INK = rgb(0.11, 0.09, 0.16)
const SOFT = rgb(0.42, 0.39, 0.48)
const PAPER = rgb(0.99, 0.97, 0.92)
const CREAM = rgb(0.98, 0.94, 0.86)
const ACCENT = rgb(1, 0.42, 0.27)

/** Standard PDF fonts cannot draw emoji or fancy punctuation. */
function clean(text: string): string {
  return text
    .replace(/[\u2018\u2019\u201B]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[^\n\x20-\x7E\u00A1-\u00FF]/g, '')
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = []
  for (const paragraph of clean(text).split(/\r?\n/)) {
    const words = paragraph.split(/\s+/).filter(Boolean)
    if (words.length === 0) {
      lines.push('')
      continue
    }
    let line = ''
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word
      if (font.widthOfTextAtSize(candidate, size) <= width) {
        line = candidate
        continue
      }
      if (line) lines.push(line)
      line = word
      while (font.widthOfTextAtSize(line, size) > width && line.length > 1) {
        let cut = line.length
        while (cut > 1 && font.widthOfTextAtSize(line.slice(0, cut), size) > width) cut -= 1
        lines.push(line.slice(0, cut))
        line = line.slice(cut)
      }
    }
    if (line) lines.push(line)
  }
  return lines
}

function drawCentered(page: PDFPage, text: string, font: PDFFont, size: number, y: number, color: RGB): void {
  const safe = clean(text)
  if (!safe) return
  const width = font.widthOfTextAtSize(safe, size)
  page.drawText(safe, { x: (PAGE_W - width) / 2, y, size, font, color })
}

export async function exportStorybook(
  project: Project,
  characters: Character[],
  author: string,
): Promise<Blob> {
  const doc = await PDFDocument.create()
  const title = storyTitle(project)
  const authorName = author.trim() || 'Mustaeenah'

  doc.setTitle(title)
  doc.setAuthor(authorName)
  doc.setCreator('MustaCreates')

  const body = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)

  const byId = new Map(characters.map((character) => [character.id, character]))
  const images = new Map<string, PDFImage | null>()

  const spriteFor = async (id: string): Promise<PDFImage | null> => {
    if (images.has(id)) return images.get(id) ?? null
    const character = byId.get(id)
    let image: PDFImage | null = null
    // A saved animation pose beats the flat drawing: that is the one she framed.
    const picture = character?.pose ?? character?.sprite
    if (picture) {
      try {
        image = await doc.embedPng(await picture.arrayBuffer())
      } catch {
        image = null
      }
    }
    images.set(id, image)
    return image
  }

  const coverCharacter =
    (project.coverCharacterId ? byId.get(project.coverCharacterId) : undefined) ?? characters[0]
  const coverImage = coverCharacter ? await spriteFor(coverCharacter.id) : null

  // Cover
  const cover = doc.addPage([PAGE_W, PAGE_H])
  cover.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: CREAM })
  cover.drawRectangle({ x: 0, y: PAGE_H - 18, width: PAGE_W, height: 18, color: ACCENT })

  let top = PAGE_H - 84
  if (coverImage) {
    const scale = Math.min(230 / coverImage.width, 230 / coverImage.height)
    const width = coverImage.width * scale
    const height = coverImage.height * scale
    cover.drawImage(coverImage, { x: (PAGE_W - width) / 2, y: top - height, width, height })
    top -= height + 36
  }

  for (const line of wrap(title, bold, 25, CONTENT_W)) {
    const width = bold.widthOfTextAtSize(line, 25)
    cover.drawText(line, { x: (PAGE_W - width) / 2, y: top, size: 25, font: bold, color: INK })
    top -= 31
  }
  top -= 4
  drawCentered(cover, `A story by ${authorName}`, body, 12, top, SOFT)
  drawCentered(cover, 'Made in MustaCreates', bold, 9, MARGIN + 8, SOFT)

  // Cast
  const cast = characters.filter((character) => character.name.trim() || character.sprite)
  if (cast.length > 0) {
    let page = doc.addPage([PAGE_W, PAGE_H])
    const startPage = () => {
      page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: PAPER })
      page.drawText('The Cast', { x: MARGIN, y: PAGE_H - 64, size: 22, font: bold, color: INK })
      return PAGE_H - 96
    }
    let cursor = startPage()
    for (const character of cast) {
      const image = await spriteFor(character.id)
      const cardHeight = 86
      if (cursor - cardHeight < MARGIN + 20) {
        page = doc.addPage([PAGE_W, PAGE_H])
        cursor = startPage()
      }
      page.drawRectangle({
        x: MARGIN,
        y: cursor - cardHeight,
        width: CONTENT_W,
        height: cardHeight,
        color: rgb(1, 1, 1),
        borderColor: CREAM,
        borderWidth: 1,
      })
      let textX = MARGIN + 14
      if (image) {
        const scale = Math.min(66 / image.width, 66 / image.height)
        const width = image.width * scale
        const height = image.height * scale
        page.drawImage(image, {
          x: MARGIN + 11,
          y: cursor - cardHeight + (cardHeight - height) / 2,
          width,
          height,
        })
        textX = MARGIN + 11 + width + 12
      }
      page.drawText(clean(characterLabel(character)), {
        x: textX,
        y: cursor - 22,
        size: 13,
        font: bold,
        color: INK,
      })
      const details = [
        character.age ? `Age: ${character.age}` : '',
        character.powers ? `Powers: ${character.powers}` : '',
        character.fear ? `Biggest fear: ${character.fear}` : '',
      ].filter(Boolean)
      let lineY = cursor - 38
      const textWidth = PAGE_W - MARGIN - 14 - textX
      for (const detail of details) {
        for (const line of wrap(detail, body, 9, textWidth).slice(0, 2)) {
          page.drawText(line, { x: textX, y: lineY, size: 9, font: body, color: SOFT })
          lineY -= 12
        }
      }
      cursor -= cardHeight + 12
    }
  }

  // Story pages
  const storyPages = project.pages.filter((page) => page.text.trim() || page.cast.length > 0)
  for (const [index, storyPage] of storyPages.entries()) {
    const star = pageStar(storyPage)
    const starImage = star ? await spriteFor(star) : null
    const supporting: PDFImage[] = []
    for (const id of storyPage.cast.slice(0, 4)) {
      if (id === star) continue
      const image = await spriteFor(id)
      if (image) supporting.push(image)
    }

    let page = doc.addPage([PAGE_W, PAGE_H])
    page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: PAPER })
    page.drawText(String(index + 1), {
      x: PAGE_W - MARGIN - 6,
      y: PAGE_H - 42,
      size: 10,
      font: bold,
      color: SOFT,
    })

    let top = PAGE_H - 56

    // The star of the page, drawn big: this is what makes it a picture book.
    if (starImage) {
      const scale = Math.min(0.92 * CONTENT_W / starImage.width, 240 / starImage.height)
      const width = starImage.width * scale
      const height = starImage.height * scale
      page.drawImage(starImage, {
        x: (PAGE_W - width) / 2,
        y: top - height,
        width,
        height,
      })
      top -= height + 22
    }

    // Supporting cast as small chips under the star.
    if (supporting.length > 0) {
      let x = MARGIN
      for (const image of supporting) {
        const scale = Math.min(40 / image.width, 40 / image.height)
        const width = image.width * scale
        const height = image.height * scale
        page.drawImage(image, { x, y: top - height, width, height })
        x += width + 10
      }
      top -= 52
    }

    let y = top
    for (const line of wrap(storyPage.text, body, 12.5, CONTENT_W)) {
      if (y < MARGIN + 24) {
        page = doc.addPage([PAGE_W, PAGE_H])
        page.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: PAPER })
        y = PAGE_H - 56
      }
      if (line) page.drawText(line, { x: MARGIN, y, size: 12.5, font: body, color: INK })
      y -= 19
    }
  }

  // Back cover with the auto-credit
  const back = doc.addPage([PAGE_W, PAGE_H])
  back.drawRectangle({ x: 0, y: 0, width: PAGE_W, height: PAGE_H, color: CREAM })
  back.drawRectangle({ x: 0, y: PAGE_H - 18, width: PAGE_W, height: 18, color: ACCENT })
  drawCentered(back, 'The End', bold, 24, PAGE_H / 2 + 30, INK)
  drawCentered(back, title, body, 12, PAGE_H / 2 - 2, SOFT)
  drawCentered(back, `by ${authorName}`, body, 12, PAGE_H / 2 - 22, SOFT)
  drawCentered(back, `Made in MustaCreates by ${authorName}`, bold, 10, MARGIN + 34, SOFT)
  drawCentered(back, new Date().toLocaleDateString(), body, 9, MARGIN + 18, SOFT)

  const bytes = await doc.save()
  return new Blob([new Uint8Array(bytes)], { type: 'application/pdf' })
}
