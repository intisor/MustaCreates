const cache = new WeakMap<Blob, string>()

/** Stable object URL per blob, so re-renders do not leak URLs. */
export function blobUrl(blob: Blob | null | undefined): string | null {
  if (!blob) return null
  const hit = cache.get(blob)
  if (hit) return hit
  const url = URL.createObjectURL(blob)
  cache.set(blob, url)
  return url
}

/**
 * The picture to show for a character: a saved animation pose if she froze one,
 * otherwise the drawing itself.
 */
export function pictureUrl(character: {
  sprite?: Blob | null
  pose?: Blob | null
}): string | null {
  return blobUrl(character.pose ?? character.sprite ?? null)
}
