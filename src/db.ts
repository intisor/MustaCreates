import type { Character, Project } from './types'
import type { Scene } from './lib/scene'

const DB_NAME = 'mustacreates'
/**
 * v1 held projects and characters. v2 adds scenes.
 *
 * Bumping the version is how an app that is already installed on her phone gains a
 * new store: the upgrade runs once, and the existing stories are left untouched.
 */
const DB_VERSION = 2
const PROJECTS = 'projects'
const CHARACTERS = 'characters'
const SCENES = 'scenes'

let dbPromise: Promise<IDBDatabase> | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(CHARACTERS)) db.createObjectStore(CHARACTERS, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(SCENES)) db.createObjectStore(SCENES, { keyPath: 'id' })
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error ?? new Error('Could not open studio storage'))
    })
  }
  return dbPromise
}

function fromRequest<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Storage request failed'))
  })
}

async function objectStore(name: string, mode: IDBTransactionMode): Promise<IDBObjectStore> {
  const db = await openDb()
  return db.transaction(name, mode).objectStore(name)
}

export async function loadProjects(): Promise<Project[]> {
  return fromRequest<Project[]>((await objectStore(PROJECTS, 'readonly')).getAll())
}

export async function loadCharacters(): Promise<Character[]> {
  return fromRequest<Character[]>((await objectStore(CHARACTERS, 'readonly')).getAll())
}

export async function saveProject(project: Project): Promise<void> {
  await fromRequest((await objectStore(PROJECTS, 'readwrite')).put(project))
}

export async function deleteProject(id: string): Promise<void> {
  await fromRequest((await objectStore(PROJECTS, 'readwrite')).delete(id))
}

export async function saveCharacter(character: Character): Promise<void> {
  await fromRequest((await objectStore(CHARACTERS, 'readwrite')).put(character))
}

export async function deleteCharacter(id: string): Promise<void> {
  await fromRequest((await objectStore(CHARACTERS, 'readwrite')).delete(id))
}

export async function loadScenes(): Promise<Scene[]> {
  return fromRequest<Scene[]>((await objectStore(SCENES, 'readonly')).getAll())
}

export async function saveScene(scene: Scene): Promise<void> {
  await fromRequest((await objectStore(SCENES, 'readwrite')).put(scene))
}

export async function deleteScene(id: string): Promise<void> {
  await fromRequest((await objectStore(SCENES, 'readwrite')).delete(id))
}
