import type { Character, Project } from '../types'
import { legacySceneToCartoon, readCartoon, type Cartoon } from './cartoon'

const BACKUP_APP = 'MustaCreates'
/**
 * 1: projects + characters. 2: cartoons as one-shot scenes. 3: cartoons as shots.
 *
 * Reading is deliberately tolerant of all three, so a backup taken before cartoons
 * existed still restores, a v2 file becomes a one-shot cartoon, and one taken today
 * can still be read by a copy of the app that only knows about scenes.
 */
const BACKUP_VERSION = 3

type StoredCharacter = Omit<Character, 'sprite' | 'pose'> & {
  sprite: string | null
  pose?: string | null
}

type BackupFile = {
  app: string
  version: number
  exportedAt: string
  author: string
  projects: Project[]
  characters: StoredCharacter[]
  cartoons?: Cartoon[]
  /** v1 and v2 files only, kept in the type so reading stays honest about them. */
  scenes?: unknown[]
}

export type BackupContents = {
  projects: Project[]
  characters: Character[]
  cartoons: Cartoon[]
  author: string
}

async function toDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return `data:${blob.type || 'application/octet-stream'};base64,${btoa(binary)}`
}

function fromDataUrl(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(',')
  const mime = /:(.*?);/.exec(header ?? '')?.[1] ?? 'image/png'
  const binary = atob(base64 ?? '')
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
  return new Blob([bytes], { type: mime })
}

export async function createBackup(
  projects: Project[],
  characters: Character[],
  author: string,
  cartoons: Cartoon[] = [],
): Promise<Blob> {
  const payload: BackupFile = {
    app: BACKUP_APP,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    author,
    projects,
    characters: await Promise.all(
      characters.map(async (character) => ({
        ...character,
        sprite: character.sprite ? await toDataUrl(character.sprite) : null,
        pose: character.pose ? await toDataUrl(character.pose) : null,
      })),
    ),
    cartoons,
  }
  return new Blob([JSON.stringify(payload)], { type: 'application/json' })
}

function readCartoons(data: Partial<BackupFile>): Cartoon[] {
  // A version 3 file: read the shots directly.
  if (Array.isArray(data.cartoons)) {
    return data.cartoons
      .map((cartoon) => readCartoon(cartoon))
      .filter((cartoon): cartoon is Cartoon => cartoon !== null)
  }
  // A version 1 or 2 file: old scenes become one-shot cartoons.
  if (Array.isArray(data.scenes)) {
    return data.scenes
      .map((scene) => legacySceneToCartoon(scene))
      .filter((cartoon): cartoon is Cartoon => cartoon !== null)
  }
  return []
}

export async function readBackup(file: { text: () => Promise<string> }): Promise<BackupContents> {
  const data = JSON.parse(await file.text()) as Partial<BackupFile>
  if (data.app !== BACKUP_APP || !Array.isArray(data.projects)) {
    throw new Error('That is not a MustaCreates backup file')
  }
  const characters = (data.characters ?? []).map((character) => ({
    ...character,
    sprite: character.sprite ? fromDataUrl(character.sprite) : null,
    pose: character.pose ? fromDataUrl(character.pose) : null,
  })) as Character[]
  return {
    projects: data.projects as Project[],
    characters,
    // One damaged cartoon is skipped, not fatal.
    cartoons: readCartoons(data),
    author: typeof data.author === 'string' ? data.author : '',
  }
}
