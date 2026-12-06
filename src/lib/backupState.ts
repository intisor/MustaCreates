/**
 * "Should I nag her about a backup?"
 *
 * All the writing lives in one phone's browser storage, so a cleared browser or a
 * broken phone loses everything. This decides when the settings screen mentions it —
 * gently, and never on a fresh install where there is nothing to lose yet.
 */

const DAY = 24 * 60 * 60 * 1000

export type BackupState = {
  /** True when there is real work that is not in a backup file. */
  shouldWarn: boolean
  /** Whole days since the last backup, or null if she never made one. */
  daysSince: number | null
}

export function backupState(
  work: { projects: number; characters: number },
  lastBackupAt: number,
  now = Date.now(),
): BackupState {
  if (work.projects === 0 && work.characters === 0) {
    return { shouldWarn: false, daysSince: null }
  }

  // A backup that never happened (or a timestamp from the future) counts as "never".
  if (!lastBackupAt || lastBackupAt > now) {
    return { shouldWarn: true, daysSince: null }
  }

  const daysSince = Math.floor((now - lastBackupAt) / DAY)
  // Weekly is enough: it must not become the same nag as a broken app.
  return { shouldWarn: daysSince >= 7, daysSince }
}

export function backupNote(state: BackupState): string {
  if (!state.shouldWarn) return 'Everything is backed up'
  if (state.daysSince === null) return 'You have not saved a backup yet'
  if (state.daysSince === 1) return 'Last backup was yesterday'
  return `Last backup was ${state.daysSince} days ago`
}
