import type { Character, Project } from '../types'
import { readScene, type Scene } from './scene'

const BACKUP_APP = 'MustaCreates'
/**
 * 1: projects + characters. 2: cartoons (scenes) as well.
 *
 * Reading is deliberately tolerant of both, so a backup taken before cartoons
 * existed still restores, and one taken after can still be read by an older copy.
 */
const BACKUP_VERSION = 2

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
  scenes?: Scene[]
}

export type BackupContents = {
  projects: Project[]
  characters: Character[]
  scenes: Scene[]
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
  scenes: Scene[] = [],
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
    scenes,
  }
  return new Blob([JSON.stringify(payload)], { type: 'application/json' })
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
    // A version 1 file simply has no cartoons; a damaged one is skipped, not fatal.
    scenes: Array.isArray(data.scenes)
      ? data.scenes.map((scene) => readScene(scene)).filter((scene): scene is Scene => scene !== null)
      : [],
    author: typeof data.author === 'string' ? data.author : '',
  }
}
