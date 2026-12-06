import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  deleteCharacter,
  deleteProject,
  loadCharacters,
  loadProjects,
  saveCharacter,
  saveProject,
} from '../src/db'
import type { Character, Project } from '../src/types'

function makeProject(overrides: Partial<Project> = {}): Project {
  return {
    id: 'p1',
    title: 'The Ice Bridge',
    pages: [{ id: 'pg1', text: 'Once.', cast: [] }],
    coverCharacterId: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

function makeCharacter(overrides: Partial<Character> = {}): Character {
  return {
    id: 'c1',
    name: 'Zara',
    age: '9',
    powers: 'Ice boots',
    fear: 'The dark',
    notes: '',
    sprite: null,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  }
}

beforeEach(async () => {
  for (const project of await loadProjects()) await deleteProject(project.id)
  for (const character of await loadCharacters()) await deleteCharacter(character.id)
})

describe('projects', () => {
  it('starts empty', async () => {
    expect(await loadProjects()).toEqual([])
  })

  it('saves and loads a project', async () => {
    const project = makeProject()
    await saveProject(project)
    expect(await loadProjects()).toEqual([project])
  })

  it('updates in place instead of duplicating', async () => {
    await saveProject(makeProject())
    await saveProject(makeProject({ title: 'Renamed', updatedAt: 9 }))
    const projects = await loadProjects()
    expect(projects).toHaveLength(1)
    expect(projects[0].title).toBe('Renamed')
  })

  it('keeps several projects apart', async () => {
    await saveProject(makeProject({ id: 'p1', title: 'One' }))
    await saveProject(makeProject({ id: 'p2', title: 'Two' }))
    const titles = (await loadProjects()).map((project) => project.title).sort()
    expect(titles).toEqual(['One', 'Two'])
  })

  it('deletes a project', async () => {
    await saveProject(makeProject({ id: 'p1' }))
    await saveProject(makeProject({ id: 'p2' }))
    await deleteProject('p1')
    const remaining = await loadProjects()
    expect(remaining).toHaveLength(1)
    expect(remaining[0].id).toBe('p2')
  })

  it('round-trips page text and cast lists', async () => {
    const project = makeProject({
      pages: [
        { id: 'a', text: 'First page', cast: ['c1', 'c2'] },
        { id: 'b', text: 'Second page', cast: [] },
      ],
    })
    await saveProject(project)
    const [stored] = await loadProjects()
    expect(stored.pages).toEqual(project.pages)
  })
})

describe('characters', () => {
  it('saves and loads a character', async () => {
    const character = makeCharacter()
    await saveCharacter(character)
    expect(await loadCharacters()).toEqual([character])
  })

  it('round-trips a sticker blob', async () => {
    const sprite = new Blob([new Uint8Array([9, 8, 7])], { type: 'image/png' })
    await saveCharacter(makeCharacter({ sprite }))
    const [stored] = await loadCharacters()
    expect(stored.sprite).toBeInstanceOf(Blob)
    expect(stored.sprite?.type).toBe('image/png')
    expect(Array.from(new Uint8Array(await stored.sprite!.arrayBuffer()))).toEqual([9, 8, 7])
  })

  it('updates a character in place', async () => {
    await saveCharacter(makeCharacter())
    await saveCharacter(makeCharacter({ name: 'Zara the Brave' }))
    const characters = await loadCharacters()
    expect(characters).toHaveLength(1)
    expect(characters[0].name).toBe('Zara the Brave')
  })

  it('deletes a character', async () => {
    await saveCharacter(makeCharacter({ id: 'c1' }))
    await deleteCharacter('c1')
    expect(await loadCharacters()).toEqual([])
  })

  it('does not mix characters and projects', async () => {
    await saveProject(makeProject())
    await saveCharacter(makeCharacter())
    expect(await loadProjects()).toHaveLength(1)
    expect(await loadCharacters()).toHaveLength(1)
  })
})
