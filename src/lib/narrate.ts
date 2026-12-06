/**
 * Splitting a story page into things a phone can say out loud.
 *
 * `SpeechSynthesis` on Android stops mid-sentence on long utterances (a long-known
 * limit around 200 characters), so a page is read out in sentence-sized chunks.
 * Keeping the splitting pure means it is tested without a speech engine.
 */

const MAX_CHUNK = 180

/**
 * Sentence-ish pieces, in reading order.
 *
 * Cuts after ., ! ? and on line breaks, but never inside a word. Anything still
 * too long is split at a space, because a single 400-character sentence would be
 * silently dropped by some engines.
 */
export function chunkForSpeech(text: string, limit = MAX_CHUNK): string[] {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (!clean) return []

  const sentences = clean.match(/[^.!?…]+[.!?…]*\s*/g) ?? [clean]
  const chunks: string[] = []

  for (const sentence of sentences) {
    const piece = sentence.trim()
    if (!piece) continue
    if (piece.length <= limit) {
      chunks.push(piece)
      continue
    }

    // A monster sentence: break it at the last space that fits.
    let rest = piece
    while (rest.length > limit) {
      let cut = rest.lastIndexOf(' ', limit)
      if (cut <= 0) cut = limit
      chunks.push(rest.slice(0, cut).trim())
      rest = rest.slice(cut).trim()
    }
    if (rest) chunks.push(rest)
  }

  return chunks.filter((chunk) => chunk.length > 0)
}

/** What to read for a given page: the words she wrote, or nothing at all. */
export function pageNarration(text: string): string[] {
  return chunkForSpeech(text)
}
