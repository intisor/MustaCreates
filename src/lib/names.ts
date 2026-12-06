/**
 * Friendly names for a character she drew but never named.
 *
 * A blank box should never become "Unnamed" on a sticker, a cast card or a story
 * page. Kept in one place so the character sheet and the cast agree.
 */
export const NAME_DECK = [
  'Zara',
  'Nia',
  'Kofi',
  'Amara',
  'Sami',
  'Luna',
  'Bilal',
  'Aisha',
  'Tariq',
  'Yara',
  'Idris',
  'Noor',
]

/** Picks a deck name that nobody else is using yet, if there is one. */
export function pickName(taken: string[]): string {
  const free = NAME_DECK.filter((name) => !taken.includes(name))
  const pool = free.length > 0 ? free : NAME_DECK
  return pool[Math.floor(Math.random() * pool.length)]
}

/**
 * The name to *show* for a character, which is not the name to save.
 *
 * Showing a deck name for a blank character keeps the grid readable without
 * inventing a name she did not choose and cannot edit.
 */
export function characterLabel(character: { name: string; id: string }, index = 0): string {
  const typed = character.name.trim()
  if (typed) return typed
  // Stable per character, so the same card does not rename itself on every render.
  let hash = 0
  for (let i = 0; i < character.id.length; i++) hash = (hash + character.id.charCodeAt(i)) % 1000
  return NAME_DECK[(hash + index) % NAME_DECK.length]
}
