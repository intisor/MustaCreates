import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { formatBytes, timeAgo } from '../src/lib/format'

const NOW = new Date('2026-12-04T12:00:00Z').getTime()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(NOW)
})

afterEach(() => {
  vi.useRealTimers()
})

describe('timeAgo', () => {
  it('handles the missing timestamp', () => {
    expect(timeAgo(0)).toBe('just now')
  })

  it('says just now for the current moment', () => {
    expect(timeAgo(NOW)).toBe('just now')
  })

  it('counts minutes', () => {
    expect(timeAgo(NOW - 2 * 60_000)).toBe('2 min ago')
  })

  it('counts hours', () => {
    expect(timeAgo(NOW - 3 * 3_600_000)).toBe('3 hr ago')
  })

  it('says yesterday after a day', () => {
    expect(timeAgo(NOW - 25 * 3_600_000)).toBe('yesterday')
  })

  it('counts days', () => {
    expect(timeAgo(NOW - 4 * 24 * 3_600_000)).toBe('4 days ago')
  })

  it('falls back to a date after a month', () => {
    expect(timeAgo(NOW - 45 * 24 * 3_600_000)).not.toContain('days ago')
  })
})

describe('formatBytes', () => {
  it('shows zero as 0 MB', () => {
    expect(formatBytes(0)).toBe('0 MB')
  })

  it('shows kilobytes below a megabyte', () => {
    expect(formatBytes(512)).toBe('1 KB')
    expect(formatBytes(64 * 1024)).toBe('64 KB')
  })

  it('shows megabytes', () => {
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB')
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB')
  })

  it('shows gigabytes above 1024 MB', () => {
    expect(formatBytes(2 * 1024 * 1024 * 1024)).toBe('2.00 GB')
  })
})
