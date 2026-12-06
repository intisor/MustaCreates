import { describe, expect, it } from 'vitest'
import { chunkForSpeech, pageNarration } from '../src/lib/narrate'

describe('chunkForSpeech', () => {
  it('returns nothing for a blank page', () => {
    expect(chunkForSpeech('')).toEqual([])
    expect(chunkForSpeech('   \n  ')).toEqual([])
  })

  it('keeps a short page as one chunk', () => {
    expect(chunkForSpeech('Zara climbed the hill.')).toEqual(['Zara climbed the hill.'])
  })

  it('splits at sentence ends', () => {
    expect(chunkForSpeech('She ran. Then she stopped! Was it gone?')).toEqual([
      'She ran.',
      'Then she stopped!',
      'Was it gone?',
    ])
  })

  it('collapses newlines and double spaces first', () => {
    expect(chunkForSpeech('One line\n\nAnother   line.')).toEqual(['One line Another line.'])
  })

  it('keeps every chunk under the engine limit', () => {
    const long = Array.from({ length: 20 }, (_, i) => `Sentence number ${i + 1} is here.`).join(' ')
    for (const chunk of chunkForSpeech(long, 80)) expect(chunk.length).toBeLessThanOrEqual(80)
  })

  it('breaks one enormous sentence at a space, never mid-word', () => {
    const monster = `${'word '.repeat(120).trim()}.`
    const chunks = chunkForSpeech(monster, 60)
    expect(chunks.length).toBeGreaterThan(1)
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(60)
      // No half words: each piece begins on a whole word.
      expect(chunk.startsWith('word')).toBe(true)
    }
  })

  it('rejoins to the original words', () => {
    const text = 'She ran fast. He was slow. They met at the river.'
    expect(chunkForSpeech(text).join(' ')).toBe(text)
  })

  it('never drops trailing text', () => {
    const text = `${'a'.repeat(200)} end`
    expect(chunkForSpeech(text, 50).join(' ')).toContain('end')
  })
})

describe('pageNarration', () => {
  it('reads the words on the page', () => {
    expect(pageNarration('Zara froze the river.')).toEqual(['Zara froze the river.'])
  })

  it('says nothing for a picture-only page', () => {
    expect(pageNarration('')).toEqual([])
  })
})
