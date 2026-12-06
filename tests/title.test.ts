import { describe, expect, it } from 'vitest'
import { UNTITLED, storyTitle } from '../src/lib/title'

describe('storyTitle', () => {
  it('uses the title she typed', () => {
    expect(storyTitle({ title: 'Zara and the Moon' })).toBe('Zara and the Moon')
  })

  it('trims stray spaces', () => {
    expect(storyTitle({ title: '  The Ice Bridge  ' })).toBe('The Ice Bridge')
  })

  it('names an empty story instead of leaving it blank', () => {
    expect(storyTitle({ title: '' })).toBe(UNTITLED)
  })

  it('treats spaces-only as empty', () => {
    expect(storyTitle({ title: '   ' })).toBe(UNTITLED)
  })

  it('has a friendly default, not "Untitled"', () => {
    expect(UNTITLED).toBe('My story')
  })
})
