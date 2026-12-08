import { useEffect, useState } from 'react'
import type { Character, Project } from '../types'
import type { Cartoon } from '../lib/cartoon'
import { createBackup } from '../lib/backup'
import { downloadBlob } from '../lib/files'
import { formatBytes } from '../lib/format'
import { backupNote, backupState } from '../lib/backupState'

const BACKUP_KEY = 'mustacreates:lastBackup'

function readLastBackup(): number {
  try {
    return Number(localStorage.getItem(BACKUP_KEY) ?? 0) || 0
  } catch {
    return 0
  }
}

type Props = {
  author: string
  onAuthor: (author: string) => void
  projects: Project[]
  characters: Character[]
  cartoons: Cartoon[]
  onImport: (file: File) => void
  onNotify: (message: string) => void
  onClose: () => void
}

export default function SettingsSheet({
  author,
  onAuthor,
  projects,
  characters,
  cartoons,
  onImport,
  onNotify,
  onClose,
}: Props) {
  const [usage, setUsage] = useState({ used: 0, quota: 0 })
  const [protectedStorage, setProtectedStorage] = useState<boolean | null>(null)
  const [lastBackup, setLastBackup] = useState(readLastBackup)

  useEffect(() => {
    let alive = true
    const load = async () => {
      if (!navigator.storage) return
      const estimate = await navigator.storage.estimate()
      const persisted = navigator.storage.persisted ? await navigator.storage.persisted() : false
      if (!alive) return
      setUsage({ used: estimate.usage ?? 0, quota: estimate.quota ?? 0 })
      setProtectedStorage(persisted)
    }
    void load()
    return () => {
      alive = false
    }
  }, [])

  const protect = async () => {
    if (!navigator.storage?.persist) return
    const granted = await navigator.storage.persist()
    setProtectedStorage(granted)
    onNotify(granted ? 'Studio data is protected' : 'The browser has not protected it yet')
  }

  const backup = async () => {
    const blob = await createBackup(projects, characters, author, cartoons)
    downloadBlob(blob, `mustacreates-${new Date().toISOString().slice(0, 10)}.musta.json`)
    const now = Date.now()
    setLastBackup(now)
    try {
      localStorage.setItem(BACKUP_KEY, String(now))
    } catch {
      // storage may be unavailable
    }
    onNotify('Backup saved')
  }

  const ratio = usage.quota ? Math.min(1, usage.used / usage.quota) : 0
  const state = backupState(
    { projects: projects.length, characters: characters.length },
    lastBackup,
  )

  return (
    <div className="sheet-layer" role="dialog" aria-modal="true">
      <div className="sheet">
        <div className="sheet-head">
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
          <strong>Settings</strong>
          <span className="sheet-head-spacer" />
        </div>

        <div className="sheet-body">
          <label className="field">
            <span>Your name (printed on your books)</span>
            <input value={author} onChange={(event) => onAuthor(event.target.value)} />
          </label>

          <div>
            <div className="setting-row">
              <span>Room used on this phone</span>
              <strong>
                {formatBytes(usage.used)}
                {usage.quota ? ` of ${formatBytes(usage.quota)}` : ''}
              </strong>
            </div>
            <div className="storage-bar">
              <span style={{ width: `${Math.max(2, ratio * 100)}%` }} />
            </div>
          </div>

          <div className="setting-row">
            <span>
              Keeping it safe
              <br />
              <span className="hint">
                {protectedStorage === null
                  ? 'Checking…'
                  : protectedStorage
                    ? 'This phone will not tidy it away'
                    : 'The phone could tidy it away on its own'}
              </span>
            </span>
            {!protectedStorage && (
              <button className="btn btn-ghost btn-sm" onClick={() => void protect()}>
                Keep it safe
              </button>
            )}
          </div>

          <div className="settings-actions">
            <button className="btn btn-primary" onClick={() => void backup()}>
              Save a copy of everything
            </button>
            <label className="btn btn-ghost upload-btn">
              Bring a copy back
              <input
                type="file"
                accept="application/json,.json"
                hidden
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) onImport(file)
                  event.target.value = ''
                }}
              />
            </label>
          </div>

          <p className={`backup-note ${state.shouldWarn ? 'warn' : ''}`}>
            {backupNote(state)}
          </p>

          <p className="hint">
            A copy is one file with all your stories, people, cartoons and drawings inside. Keep it in
            Drive or send it to a grown-up — a phone can get lost.
          </p>

          <p className="credit">Made in MustaCreates by {author.trim() || 'Mustaeenah'}</p>
        </div>
      </div>
    </div>
  )
}
