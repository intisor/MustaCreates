import type { Backdrop, Character, Project, Prop } from './types'
import { readSavedScene, type Cartoon, type SavedScene } from './lib/cartoon'
import { readMove, type Move } from './lib/motions'
import type { Scene } from './lib/scene'
import { legacySceneToCartoon, readCartoon } from './lib/cartoon'

const DB_NAME = 'mustacreates'
/**
 * v1 held projects and characters. v2 added scenes. v3 adds cartoons — a scene
 * grew into a list of shots, so the new shape needs its own store.
 *
 * Bumping the version is how an app that is already installed on her phone gains a
 * new store: the upgrade runs once, and the existing stories are left untouched.
 */
const DB_VERSION = 5
const PROJECTS = 'projects'
const CHARACTERS = 'characters'
const SCENES = 'scenes'
const CARTOONS = 'cartoons'
const PROPS = 'props'
const BACKDROPS = 'backdrops'
const MOVES = 'moves'
const SAVED_SCENES = 'savedScenes'

let dbPromise: Promise<IDBDatabase> | null = null
let openHandle: IDBDatabase | null = null

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = (event) => {
        const db = request.result
        const transaction = request.transaction
        if (!db.objectStoreNames.contains(PROJECTS)) db.createObjectStore(PROJECTS, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(CHARACTERS)) db.createObjectStore(CHARACTERS, { keyPath: 'id' })
        // The old scene store is kept, never dropped: throwing away her work during
        // an upgrade is the one thing a migration must not do.
        if (!db.objectStoreNames.contains(SCENES)) db.createObjectStore(SCENES, { keyPath: 'id' })

        // v4: the things she draws that are not characters — props and backdrops.
        // A new store per kind, so a broken prop can never cost her a cartoon.
        if (!db.objectStoreNames.contains(PROPS)) db.createObjectStore(PROPS, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(BACKDROPS)) db.createObjectStore(BACKDROPS, { keyPath: 'id' })
        // v5: the behaviours and situations she invents — moves and saved scenes.
        if (!db.objectStoreNames.contains(MOVES)) db.createObjectStore(MOVES, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(SAVED_SCENES)) db.createObjectStore(SAVED_SCENES, { keyPath: 'id' })

        if (!db.objectStoreNames.contains(CARTOONS)) {
          const cartoons = db.createObjectStore(CARTOONS, { keyPath: 'id' })
          // Only migrate when the scenes store already existed (an install from v2).
          if (event.oldVersion >= 2 && transaction) {
            migrateScenes(cartoons, transaction.objectStore(SCENES))
          }
        }
      }
      request.onsuccess = () => {
        openHandle = request.result
        resolve(request.result)
      }
      request.onerror = () => reject(request.error ?? new Error('Could not open studio storage'))
    })
  }
  return dbPromise
}

/**
 * Copies every old scene into the new cartoon store, inside the same upgrade
 * transaction.
 *
 * The cartoon keeps the scene's id, so running this twice cannot produce
 * duplicates. A scene that cannot be read is skipped rather than aborting the
 * whole upgrade — one damaged record must not cost her the other cartoons.
 */
function migrateScenes(cartoons: IDBObjectStore, scenes: IDBObjectStore): void {
  const cursorRequest = scenes.openCursor()
  cursorRequest.onsuccess = () => {
    const cursor = cursorRequest.result
    if (!cursor) return
    const cartoon = legacySceneToCartoon(cursor.value)
    if (cartoon) {
      try {
        cartoons.put(cartoon)
      } catch {
        // A single unreadable recording should not break the upgrade.
      }
    }
    cursor.continue()
  }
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

/** The v2 scene store: kept readable so the migration and old backups work. */
export async function loadScenes(): Promise<Scene[]> {
  return fromRequest<Scene[]>((await objectStore(SCENES, 'readonly')).getAll())
}

export async function saveScene(scene: Scene): Promise<void> {
  await fromRequest((await objectStore(SCENES, 'readwrite')).put(scene))
}

export async function deleteScene(id: string): Promise<void> {
  await fromRequest((await objectStore(SCENES, 'readwrite')).delete(id))
}

/**
 * Loads cartoons, and repairs anything that storage handed back malformed.
 *
 * Reading is defensive on purpose: a phone can be killed mid-write, and one bad
 * record must not empty the gallery.
 */
export async function loadCartoons(): Promise<Cartoon[]> {
  const stored = await fromRequest<unknown[]>((await objectStore(CARTOONS, 'readonly')).getAll())
  return stored
    .map((item) => readCartoon(item))
    .filter((cartoon): cartoon is Cartoon => cartoon !== null)
}

export async function saveCartoon(cartoon: Cartoon): Promise<void> {
  await fromRequest((await objectStore(CARTOONS, 'readwrite')).put(cartoon))
}

export async function deleteCartoon(id: string): Promise<void> {
  await fromRequest((await objectStore(CARTOONS, 'readwrite')).delete(id))
}

/** Used only by tests, so a fresh database can be opened between cases. */
export function forgetDatabase(): void {
  openHandle?.close()
  openHandle = null
  dbPromise = null
}

export async function loadProps(): Promise<Prop[]> {
  return fromRequest<Prop[]>((await objectStore(PROPS, 'readonly')).getAll())
}

export async function saveProp(prop: Prop): Promise<void> {
  await fromRequest((await objectStore(PROPS, 'readwrite')).put(prop))
}

export async function deleteProp(id: string): Promise<void> {
  await fromRequest((await objectStore(PROPS, 'readwrite')).delete(id))
}

export async function loadBackdrops(): Promise<Backdrop[]> {
  return fromRequest<Backdrop[]>((await objectStore(BACKDROPS, 'readonly')).getAll())
}

export async function saveBackdrop(backdrop: Backdrop): Promise<void> {
  await fromRequest((await objectStore(BACKDROPS, 'readwrite')).put(backdrop))
}

export async function deleteBackdrop(id: string): Promise<void> {
  await fromRequest((await objectStore(BACKDROPS, 'readwrite')).delete(id))
}

export async function loadMoves(): Promise<Move[]> {
  const stored = await fromRequest<unknown[]>((await objectStore(MOVES, 'readonly')).getAll())
  return stored.map((item) => readMove(item)).filter((item): item is Move => item !== null)
}

export async function saveMove(move: Move): Promise<void> {
  await fromRequest((await objectStore(MOVES, 'readwrite')).put(move))
}

export async function deleteMove(id: string): Promise<void> {
  await fromRequest((await objectStore(MOVES, 'readwrite')).delete(id))
}

export async function loadSavedScenes(): Promise<SavedScene[]> {
  const stored = await fromRequest<unknown[]>((await objectStore(SAVED_SCENES, 'readonly')).getAll())
  return stored
    .map((item) => readSavedScene(item))
    .filter((item): item is SavedScene => item !== null)
}

export async function saveSavedScene(scene: SavedScene): Promise<void> {
  await fromRequest((await objectStore(SAVED_SCENES, 'readwrite')).put(scene))
}

export async function deleteSavedScene(id: string): Promise<void> {
  await fromRequest((await objectStore(SAVED_SCENES, 'readwrite')).delete(id))
}
