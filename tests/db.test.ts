import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import {
  deleteCharacter,
  deleteProject,
  forgetDatabase,
  loadCartoons,
  loadCharacters,
  loadProjects,
  loadScenes,
  saveCartoon,
  saveCharacter,
  saveProject,
} from '../src/db'
import { addActor, newCartoon, setLine } from '../src/lib/cartoon'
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
  // Close the module-level connection and drop the database, so one test's saves
  // never leak into the next. `deleteDatabase` blocks until every handle is closed.
  forgetDatabase()
  await deleteDb()
})

function deleteDb(): Promise<void> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase('mustacreates')
    request.onsuccess = () => resolve()
    request.onerror = () => resolve()
    request.onblocked = () => {
      // An open connection would block the delete; nothing else holds one here.
      forgetDatabase()
      resolve()
    }
  })
}

describe('projects and characters', () => {
  it('saves and loads a project', async () => {
    await saveProject(makeProject())
    expect(await loadProjects()).toEqual([makeProject()])
  })

  it('upserts on save rather than duplicating', async () => {
    await saveProject(makeProject())
    await saveProject(makeProject({ title: 'Renamed' }))
    const projects = await loadProjects()
    expect(projects).toHaveLength(1)
    expect(projects[0].title).toBe('Renamed')
  })

  it('deletes a project by id', async () => {
    await saveProject(makeProject())
    await deleteProject('p1')
    expect(await loadProjects()).toEqual([])
  })

  it('saves and deletes a character', async () => {
    await saveCharacter(makeCharacter())
    expect((await loadCharacters())[0].name).toBe('Zara')
    await deleteCharacter('c1')
    expect(await loadCharacters()).toEqual([])
  })
})

describe('cartoons', () => {
  it('starts empty', async () => {
    expect(await loadCartoons()).toEqual([])
  })

  it('saves a cartoon with its shots, actors and words', async () => {
    const shotId = 'shot1'
    const fresh = newCartoon(10, 'cart1')
    const cartoon = { ...fresh, shots: [{ ...fresh.shots[0], id: shotId }] }
    const withActor = addActor(cartoon, shotId, 'c1', 'a1')
    const withWords = setLine(withActor, shotId, { text: 'Hello', speakerId: 'a1' })

    await saveCartoon(withWords)
    const stored = await loadCartoons()
    expect(stored).toHaveLength(1)
    expect(stored[0].id).toBe('cart1')
    expect(stored[0].shots[0].actors[0].characterId).toBe('c1')
    expect(stored[0].shots[0].lines[0].text).toBe('Hello')
  })

  it('upserts a cartoon rather than duplicating it', async () => {
    const cartoon = newCartoon(10, 'cart1')
    await saveCartoon(cartoon)
    await saveCartoon({ ...cartoon, title: 'Renamed', updatedAt: 20 })
    const stored = await loadCartoons()
    expect(stored).toHaveLength(1)
    expect(stored[0].title).toBe('Renamed')
  })
})

describe('tolerance', () => {
  it('skips a malformed record instead of emptying the gallery', async () => {
    await saveCartoon(newCartoon(10, 'good'))
    // A record that landed in the store with no usable id: `readCartoon` rejects it.
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('mustacreates')
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction('cartoons', 'readwrite')
        tx.objectStore('cartoons').put({ id: 12345, title: 'not a cartoon' })
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => {
          db.close()
          reject(tx.error)
        }
      }
      request.onerror = () => reject(request.error)
    })

    const stored = await loadCartoons()
    expect(stored).toHaveLength(1)
    expect(stored[0].id).toBe('good')
  })
})

describe('upgrading from v2', () => {
  it('copies old scenes into cartoons, without losing the original', async () => {
    forgetDatabase()
    await deleteDb()

    // Build a v2 database by hand: projects, characters and scenes, no cartoons.
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open('mustacreates', 2)
      request.onupgradeneeded = () => {
        const db = request.result
        db.createObjectStore('projects', { keyPath: 'id' })
        db.createObjectStore('characters', { keyPath: 'id' })
        db.createObjectStore('scenes', { keyPath: 'id' })
      }
      request.onsuccess = () => {
        const db = request.result
        const tx = db.transaction('scenes', 'readwrite')
        tx.objectStore('scenes').put({
          id: 'scene1',
          title: 'Old summer',
          actors: [
            {
              id: 'a1',
              characterId: 'c1',
              x: 0.4,
              y: 0.9,
              scale: 0.5,
              motion: 'walk',
              hasBones: true,
              facing: 1,
            },
          ],
          words: 'What a day',
          speakerId: 'a1',
          background: 'grass',
          createdAt: 5,
          updatedAt: 6,
        })
        tx.oncomplete = () => {
          db.close()
          resolve()
        }
        tx.onerror = () => {
          db.close()
          reject(tx.error)
        }
      }
      request.onerror = () => reject(request.error)
    })

    forgetDatabase()
    const cartoons = await loadCartoons()
    expect(cartoons).toHaveLength(1)
    expect(cartoons[0]).toMatchObject({ id: 'scene1', title: 'Old summer' })
    expect(cartoons[0].shots[0].background).toBe('grass')
    expect(cartoons[0].shots[0].actors[0].characterId).toBe('c1')
    expect(cartoons[0].shots[0].lines[0].text).toBe('What a day')
    // The old store is left intact, as a safety net.
    expect((await loadScenes())).toHaveLength(1)
  })
})
