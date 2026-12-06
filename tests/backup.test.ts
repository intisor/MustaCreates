import { describe, expect, it } from 'vitest'
import { createBackup, readBackup } from '../src/lib/backup'
import { addActor, newCartoon, setLine, type Cartoon } from '../src/lib/cartoon'
import { addActor as addSceneActor, newScene } from '../src/lib/scene'
import type { Character, Project } from '../src/types'

const project: Project = {
  id: 'p1',
  title: 'The Ice Bridge',
  pages: [{ id: 'pg1', text: 'Zara froze the river.', cast: ['c1'] }],
  coverCharacterId: 'c1',
  createdAt: 10,
  updatedAt: 20,
}

const character: Character = {
  id: 'c1',
  name: 'Zara',
  age: '9',
  powers: 'Ice boots',
  fear: 'The dark',
  notes: 'Kerfuffle',
  sprite: new Blob([new Uint8Array([1, 2, 3, 255])], { type: 'image/png' }),
  createdAt: 5,
  updatedAt: 6,
}

const asFile = (text: string) => ({ text: async () => text })

function makeCartoon(): Cartoon {
  const fresh = newCartoon(1, 'cart1')
  const shotId = 'shot1'
  const base = { ...fresh, title: 'Zara and the Moon', shots: [{ ...fresh.shots[0], id: shotId }] }
  return setLine(addActor(base, shotId, 'c1', 'a1'), shotId, {
    text: 'Hello, moon!',
    speakerId: 'a1',
  })
}

const scene = {
  ...addSceneActor(newScene(1), 'c1', true, 'a1'),
  title: 'Zara and the Moon',
  words: 'Hello, moon!',
}

describe('createBackup', () => {
  it('writes a JSON backup carrying the app marker', async () => {
    const blob = await createBackup([project], [character], 'Mustaeenah')
    expect(blob.type).toBe('application/json')
    const parsed = JSON.parse(await blob.text())
    expect(parsed.app).toBe('MustaCreates')
    expect(parsed.version).toBe(3)
    expect(parsed.projects).toHaveLength(1)
    expect(parsed.characters).toHaveLength(1)
  })

  it('stores the drawing as a data URL', async () => {
    const blob = await createBackup([project], [character], 'Mustaeenah')
    const parsed = JSON.parse(await blob.text())
    expect(parsed.characters[0].sprite).toMatch(/^data:image\/png;base64,/)
  })

  it('carries cartoons, with their shots, in the backup too', async () => {
    const blob = await createBackup([], [], 'Mustaeenah', [makeCartoon()])
    const parsed = JSON.parse(await blob.text())
    expect(parsed.cartoons).toHaveLength(1)
    expect(parsed.cartoons[0].title).toBe('Zara and the Moon')
    expect(parsed.cartoons[0].shots[0].actors).toHaveLength(1)
    expect(parsed.cartoons[0].shots[0].lines[0].text).toBe('Hello, moon!')
  })

  it('keeps sprite-less characters as null', async () => {
    const blob = await createBackup([], [{ ...character, sprite: null }], 'Mustaeenah')
    const parsed = JSON.parse(await blob.text())
    expect(parsed.characters[0].sprite).toBeNull()
  })

  it('timestamps the backup', async () => {
    const blob = await createBackup([], [], 'Mustaeenah')
    const parsed = JSON.parse(await blob.text())
    expect(Number.isNaN(Date.parse(parsed.exportedAt))).toBe(false)
  })
})

describe('readBackup', () => {
  it('restores projects, characters and the author', async () => {
    const blob = await createBackup([project], [character], 'Amina')
    const restored = await readBackup(asFile(await blob.text()))
    expect(restored.author).toBe('Amina')
    expect(restored.projects).toEqual([project])
    expect(restored.characters[0].name).toBe('Zara')
    expect(restored.characters[0].powers).toBe('Ice boots')
  })

  it('restores the drawing bytes and mime type', async () => {
    const blob = await createBackup([], [character], 'Mustaeenah')
    const restored = await readBackup(asFile(await blob.text()))
    const sprite = restored.characters[0].sprite
    expect(sprite).toBeInstanceOf(Blob)
    expect(sprite?.type).toBe('image/png')
    expect(Array.from(new Uint8Array(await sprite!.arrayBuffer()))).toEqual([1, 2, 3, 255])
  })

  it('keeps cast and cover references intact', async () => {
    const blob = await createBackup([project], [character], 'Mustaeenah')
    const restored = await readBackup(asFile(await blob.text()))
    expect(restored.projects[0].pages[0].cast).toEqual(['c1'])
    expect(restored.projects[0].coverCharacterId).toBe('c1')
  })

  it('rejects a file from another app', async () => {
    const foreign = JSON.stringify({ app: 'SomethingElse', projects: [] })
    await expect(readBackup(asFile(foreign))).rejects.toThrow('not a MustaCreates backup')
  })

  it('rejects a file without projects', async () => {
    await expect(readBackup(asFile(JSON.stringify({ app: 'MustaCreates' })))).rejects.toThrow()
  })

  it('rejects broken JSON', async () => {
    await expect(readBackup(asFile('{nope'))).rejects.toThrow()
  })

  it('defaults a missing author to an empty string', async () => {
    const payload = JSON.stringify({ app: 'MustaCreates', projects: [], characters: [] })
    const restored = await readBackup(asFile(payload))
    expect(restored.author).toBe('')
  })

  it('tolerates a backup without characters', async () => {
    const payload = JSON.stringify({ app: 'MustaCreates', projects: [project] })
    const restored = await readBackup(asFile(payload))
    expect(restored.characters).toEqual([])
    expect(restored.projects).toEqual([project])
  })

  it('restores cartoons with their shots', async () => {
    const blob = await createBackup([], [], 'Mustaeenah', [makeCartoon()])
    const restored = await readBackup(asFile(await blob.text()))
    expect(restored.cartoons).toHaveLength(1)
    expect(restored.cartoons[0].title).toBe('Zara and the Moon')
    expect(restored.cartoons[0].shots[0].lines[0].text).toBe('Hello, moon!')
    expect(restored.cartoons[0].shots[0].actors[0].characterId).toBe('c1')
  })

  it('still restores a version 1 file, which had no cartoons', async () => {
    const payload = JSON.stringify({
      app: 'MustaCreates',
      version: 1,
      projects: [project],
      characters: [],
    })
    const restored = await readBackup(asFile(payload))
    expect(restored.cartoons).toEqual([])
    expect(restored.projects).toEqual([project])
  })

  it('turns a version 2 file of scenes into one-shot cartoons', async () => {
    const payload = JSON.stringify({
      app: 'MustaCreates',
      version: 2,
      projects: [],
      characters: [],
      scenes: [scene],
    })
    const restored = await readBackup(asFile(payload))
    expect(restored.cartoons).toHaveLength(1)
    expect(restored.cartoons[0].title).toBe('Zara and the Moon')
    expect(restored.cartoons[0].shots[0].lines[0].text).toBe('Hello, moon!')
    expect(restored.cartoons[0].shots[0].actors).toHaveLength(1)
  })

  it('skips a damaged cartoon instead of failing the restore', async () => {
    const payload = JSON.stringify({
      app: 'MustaCreates',
      projects: [],
      cartoons: [makeCartoon(), { broken: true }, null],
    })
    const restored = await readBackup(asFile(payload))
    expect(restored.cartoons).toHaveLength(1)
    expect(restored.cartoons[0].id).toBe('cart1')
  })
})
