import { describe, expect, it } from 'vitest'
import { NAME_DECK, characterLabel, pickName } from '../src/lib/names'

describe('pickName', () => {
  it('never returns an empty name', () => {
    for (let i = 0; i < 40; i++) expect(pickName([])).toMatch(/^[A-Z][a-z]+$/)
  })

  it('avoids names already taken', () => {
    const taken = NAME_DECK.slice(0, 11)
    for (let i = 0; i < 30; i++) expect(taken).not.toContain(pickName(taken))
  })

  it('falls back to the whole deck when every name is taken', () => {
    expect(NAME_DECK).toContain(pickName([...NAME_DECK]))
  })
})

describe('characterLabel', () => {
  it('uses the name she typed', () => {
    expect(characterLabel({ id: 'a', name: 'Zara' })).toBe('Zara')
  })

  it('trims stray spaces', () => {
    expect(characterLabel({ id: 'a', name: '  Zara  ' })).toBe('Zara')
  })

  it('never shows Unnamed for a blank character', () => {
    const label = characterLabel({ id: 'abc', name: '   ' })
    expect(label).not.toBe('Unnamed')
    expect(NAME_DECK).toContain(label)
  })

  it('is stable for the same character across renders', () => {
    const character = { id: 'stable-id', name: '' }
    expect(characterLabel(character)).toBe(characterLabel(character))
    expect(characterLabel(character, 3)).toBe(characterLabel(character, 3))
  })

  it('gives a name different from the next card, usually', () => {
    const labels = new Set(
      ['id-1', 'id-2', 'id-3', 'id-4', 'id-5'].map((id, index) =>
        characterLabel({ id, name: '' }, index),
      ),
    )
    expect(labels.size).toBeGreaterThan(1)
  })
})
