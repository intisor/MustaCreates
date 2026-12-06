import { describe, expect, it } from 'vitest'
import { backupNote, backupState } from '../src/lib/backupState'

const DAY = 24 * 60 * 60 * 1000
const NOW = 1_700_000_000_000

describe('backupState', () => {
  it('never nags a studio with nothing in it', () => {
    expect(backupState({ projects: 0, characters: 0 }, 0, NOW)).toEqual({
      shouldWarn: false,
      daysSince: null,
    })
  })

  it('warns when there is work and no backup was ever made', () => {
    expect(backupState({ projects: 1, characters: 0 }, 0, NOW)).toEqual({
      shouldWarn: true,
      daysSince: null,
    })
  })

  it('stays quiet right after a backup', () => {
    const state = backupState({ projects: 2, characters: 3 }, NOW - 1000, NOW)
    expect(state.shouldWarn).toBe(false)
    expect(state.daysSince).toBe(0)
  })

  it('stays quiet within the week', () => {
    expect(backupState({ projects: 1, characters: 1 }, NOW - 6 * DAY, NOW).shouldWarn).toBe(false)
  })

  it('warns once a week has passed', () => {
    const state = backupState({ projects: 1, characters: 1 }, NOW - 8 * DAY, NOW)
    expect(state.shouldWarn).toBe(true)
    expect(state.daysSince).toBe(8)
  })

  it('treats a future timestamp as never backed up', () => {
    expect(backupState({ projects: 1, characters: 0 }, NOW + DAY, NOW).shouldWarn).toBe(true)
  })
})

describe('backupNote', () => {
  it('reassures when all is well', () => {
    expect(backupNote({ shouldWarn: false, daysSince: 2 })).toBe('Everything is backed up')
  })

  it('explains a missing backup in plain words', () => {
    expect(backupNote({ shouldWarn: true, daysSince: null })).toBe(
      'You have not saved a backup yet',
    )
  })

  it('counts days, with yesterday in words', () => {
    expect(backupNote({ shouldWarn: true, daysSince: 1 })).toBe('Last backup was yesterday')
    expect(backupNote({ shouldWarn: true, daysSince: 9 })).toBe('Last backup was 9 days ago')
  })
})
