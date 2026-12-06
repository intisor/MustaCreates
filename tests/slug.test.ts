import { describe, expect, it } from 'vitest'
import { slugify } from '../src/lib/slug'

describe('slugify', () => {
  it('lowercases and hyphenates', () => {
    expect(slugify('My Story')).toBe('my-story')
  })

  it('drops punctuation', () => {
    expect(slugify('Zara & The Moon!')).toBe('zara-the-moon')
  })

  it('collapses runs of separators', () => {
    expect(slugify('a --- b')).toBe('a-b')
  })

  it('trims leading and trailing separators', () => {
    expect(slugify('  ...Moon...  ')).toBe('moon')
  })

  it('falls back for an empty title', () => {
    expect(slugify('')).toBe('my-story')
    expect(slugify('   ')).toBe('my-story')
  })

  it('leaves an existing slug alone', () => {
    expect(slugify('already-a-slug')).toBe('already-a-slug')
  })

  it('keeps digits', () => {
    expect(slugify('Chapter 12')).toBe('chapter-12')
  })
})
