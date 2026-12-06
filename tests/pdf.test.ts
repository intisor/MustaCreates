import { readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { describe, expect, it } from 'vitest'
import { exportStorybook } from '../src/lib/pdf'
import { pdfStreamText } from './helpers/pdfText'
import type { Character, Project } from '../src/types'

const spriteBytes = new Uint8Array(readFileSync(new URL('../public/icons/icon-192.png', import.meta.url)))

function sprite(): Blob {
  return new Blob([spriteBytes], { type: 'image/png' })
}

function makeCharacter(overrides: Partial<Character> = {}): Character {
  return {
    id: 'c1',
    name: 'Zara',
    age: '9',
    powers: 'Ice boots',
    fear: 'The dark',
    notes: '',
    sprite: sprite(),
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }
}

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p1',
    title: 'Zara and the Moon',
    coverCharacterId: null,
    pages: [{ id: 'pg1', text: 'Zara climbed the hill.', cast: [] }],
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  }
}

async function build(project: Project, characters: Character[] = [], author = 'Mustaeenah') {
  const blob = await exportStorybook(project, characters, author)
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const doc = await PDFDocument.load(bytes)
  return { blob, bytes, doc, text: pdfStreamText(bytes) }
}

describe('exportStorybook', () => {
  it('returns a real PDF document', async () => {
    const { blob, bytes } = await build(makeProject())
    expect(blob.type).toBe('application/pdf')
    expect(Buffer.from(bytes.subarray(0, 5)).toString('latin1')).toBe('%PDF-')
    expect(bytes.byteLength).toBeGreaterThan(1000)
  })

  it('uses A5 portrait pages', async () => {
    const { doc } = await build(makeProject())
    for (const page of doc.getPages()) {
      expect(page.getWidth()).toBe(420)
      expect(page.getHeight()).toBe(595)
    }
  })

  it('makes a cover, the story and a back page', async () => {
    const { doc } = await build(makeProject(), [], 'Mustaeenah')
    expect(doc.getPageCount()).toBe(3)
  })

  it('adds a cast page when there are characters', async () => {
    const { doc } = await build(makeProject(), [makeCharacter()])
    expect(doc.getPageCount()).toBe(4)
  })

  it('prints the title and the author on the cover', async () => {
    const { text } = await build(makeProject(), [], 'Amina')
    expect(text).toContain('Zara and the Moon')
    expect(text).toContain('A story by Amina')
  })

  it('prints the cast with their powers and fears', async () => {
    const { text } = await build(makeProject(), [makeCharacter()])
    expect(text).toContain('The Cast')
    expect(text).toContain('Zara')
    expect(text).toContain('Ice boots')
    expect(text).toContain('The dark')
  })

  it('prints the story text', async () => {
    const { text } = await build(makeProject())
    expect(text).toContain('Zara climbed the hill.')
  })

  it('stamps the MustaCreates credit on the back page', async () => {
    const { text } = await build(makeProject(), [], 'Mustaeenah')
    expect(text).toContain('Made in MustaCreates by Mustaeenah')
    expect(text).toContain('The End')
  })

  it('falls back to Mustaeenah when the author is blank', async () => {
    const { text } = await build(makeProject(), [], '   ')
    expect(text).toContain('Made in MustaCreates by Mustaeenah')
  })

  it('uses the title, author and creator as PDF metadata', async () => {
    const { doc } = await build(makeProject({ title: '  The Ice Bridge  ' }), [], 'Amina')
    expect(doc.getTitle()).toBe('The Ice Bridge')
    expect(doc.getAuthor()).toBe('Amina')
    expect(doc.getCreator()).toBe('MustaCreates')
  })

  it('titles an untitled project', async () => {
    const { doc } = await build(makeProject({ title: '   ' }))
    expect(doc.getTitle()).toBe('My story')
  })

  it('strips emoji instead of crashing the standard font', async () => {
    const { text } = await build(
      makeProject({
        title: 'Zara 🚀 and the Moon',
        pages: [{ id: 'a', text: 'She flew 🚀 past the 🌙 moon.', cast: [] }],
      }),
    )
    expect(text).toContain('Zara')
    expect(text).toContain('and the Moon')
    expect(text).toContain('past the')
    expect(text).not.toContain('🚀')
  })

  it('skips blank pages', async () => {
    const { doc } = await build(
      makeProject({
        pages: [
          { id: 'a', text: '   ', cast: [] },
          { id: 'b', text: '', cast: [] },
        ],
      }),
    )
    expect(doc.getPageCount()).toBe(2)
  })

  it('continues a long story onto more pages', async () => {
    const long = Array.from({ length: 900 }, (_, index) => `word${index}`).join(' ')
    const { doc } = await build(makeProject({ pages: [{ id: 'a', text: long, cast: [] }] }))
    expect(doc.getPageCount()).toBeGreaterThan(4)
  })

  it('breaks one enormous word instead of hanging', async () => {
    const word = 'A'.repeat(1200)
    const { doc, text } = await build(makeProject({ pages: [{ id: 'a', text: word, cast: [] }] }))
    expect(doc.getPageCount()).toBeGreaterThan(1)
    expect(text.length).toBeGreaterThan(0)
  })

  it('ignores cast references to characters that no longer exist', async () => {
    const { doc } = await build(makeProject({ pages: [{ id: 'a', text: 'Hi.', cast: ['ghost'] }] }))
    expect(doc.getPageCount()).toBe(3)
  })

  it('renders a character that has no drawing yet', async () => {
    const { text } = await build(makeProject(), [
      makeCharacter({ id: 'c2', name: 'Bilal', sprite: null, powers: '', fear: '' }),
    ])
    expect(text).toContain('Bilal')
  })

  it('uses the chosen cover star and falls back when it is missing', async () => {
    const characters = [makeCharacter(), makeCharacter({ id: 'c2', name: 'Bilal' })]
    const withCover = await build(makeProject({ coverCharacterId: 'c2' }), characters)
    const withGhost = await build(makeProject({ coverCharacterId: 'nope' }), characters)
    expect(withCover.doc.getPageCount()).toBe(withGhost.doc.getPageCount())
    expect(withCover.text).toContain('Zara and the Moon')
  })

  it('handles a project with no pages at all', async () => {
    const { doc } = await build(makeProject({ pages: [] }), [])
    expect(doc.getPageCount()).toBe(2)
  })

  it('draws the page star big instead of a row of tiny chips', async () => {
    const characters = [makeCharacter(), makeCharacter({ id: 'c2', name: 'Bilal' })]
    const withStar = makeProject({
      pages: [{ id: 'pg1', text: 'Zara waved.', cast: ['c2', 'c1'], starCharacterId: 'c1' }],
    })
    const noCast = makeProject({ pages: [{ id: 'pg1', text: 'Zara waved.', cast: [] }] })

    const starred = await build(withStar, characters)
    const bare = await build(noCast, characters)

    // Same page count: the picture does not add a page.
    expect(starred.doc.getPageCount()).toBe(4)
    expect(bare.doc.getPageCount()).toBe(4)
    // But the starred page really embeds picture data on the story page.
    expect(starred.bytes.byteLength).toBeGreaterThan(bare.bytes.byteLength)
  })

  it('still prints a story page whose cast has no drawing', async () => {
    const { doc, text } = await build(
      makeProject({ pages: [{ id: 'a', text: 'She ran.', cast: ['c1'] }] }),
      [makeCharacter({ sprite: null })],
    )
    expect(doc.getPageCount()).toBe(4)
    expect(text).toContain('She ran.')
  })
})
