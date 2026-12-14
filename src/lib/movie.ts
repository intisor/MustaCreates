/**
 * Turning a cartoon into one video she can send.
 *
 * Pure module: it decides the frame size, which video format a browser can make,
 * the file name, and how a story becomes a cartoon in the first place. Nothing
 * here touches a canvas, so all of it is unit tested in Node.
 *
 * MP4 comes first because that is what a phone and WhatsApp play without asking
 * questions. WebM is the honest fallback: some browsers cannot record MP4.
 */

import type { Actor, Cartoon, Shot } from './cartoon'
import { DEFAULT_HOLD_MS, clampHold, newShot, nextSpot } from './cartoon'
import type { Project } from '../types'
import { slugify } from './slug'
import { storyTitle } from './title'

/** 1080 x 1080: big enough for a phone screen, small enough to encode. */
export const MOVIE_SIZE = 1080
export const MOVIE_FPS = 30
export const MOVIE_BITRATE = 6_000_000

/**
 * What we ask the recorder for, most useful first.
 *
 * `avc1` is plain H.264. The bare `video/mp4` is last so a browser that supports
 * MP4 but not that exact profile still gets a chance.
 */
export const MOVIE_MIMES: readonly string[] = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
]

export type MovieFormat = {
  mime: string
  extension: 'mp4' | 'webm'
}

/** True when the recorder can make this exact thing. */
export function movieFormats(supported: (mime: string) => boolean): MovieFormat[] {
  const formats: MovieFormat[] = []
  for (const mime of MOVIE_MIMES) {
    if (!supported(mime)) continue
    formats.push({ mime, extension: mime.startsWith('video/mp4') ? 'mp4' : 'webm' })
  }
  return formats
}

/** The best format on this device, or null when it cannot record video at all. */
export function pickMovieFormat(supported: (mime: string) => boolean): MovieFormat | null {
  return movieFormats(supported)[0] ?? null
}

/** `the-dragon-cartoon.mp4`. The name she sends should say what it is. */
export function movieFileName(title: string, extension: string): string {
  const base = title.trim() ? `${slugify(title)}-cartoon` : 'my-cartoon'
  return `${base}.${extension}`
}

/** The picture fallback: one tall strip with every shot on it. */
export function stripFileName(title: string): string {
  return movieFileName(title, 'png')
}

/** The same shot holds longer when there is more to read. */
export function holdForWords(words: string): number {
  return clampHold(DEFAULT_HOLD_MS + Math.min(4000, words.trim().length * 55))
}

/** A stage holds a crowd, not a cast of thousands. */
export const MAX_STORY_ACTORS = 8

/**
 * A story, ready to play as a cartoon.
 *
 * This is the bridge the app was missing: she writes and draws pages, and each page
 * becomes one shot — the same cast, the same place, the words as a narrator box —
 * so the whole story runs as a film without her rebuilding it by hand.
 *
 * The star she chose stands in the middle; everyone else fills the row around her.
 * A page with nobody on it still becomes a shot, because her words are the story.
 */
export function cartoonFromStory(
  project: Project,
  now = Date.now(),
  id = crypto.randomUUID(),
): Cartoon {
  const shots: Shot[] = project.pages.map((page) => {
    const base = newShot(now)
    // A repeated id would draw the same person twice, which is never meant.
    const cast = page.cast.filter((characterId, index, all) => Boolean(characterId) && all.indexOf(characterId) === index)
    const star =
      page.starCharacterId && cast.includes(page.starCharacterId)
        ? page.starCharacterId
        : cast[0]
    const order = star ? [star, ...cast.filter((characterId) => characterId !== star)] : cast

    const actors: Actor[] = []
    for (const characterId of order.slice(0, MAX_STORY_ACTORS)) {
      const spot = nextSpot(actors)
      actors.push({
        id: crypto.randomUUID(),
        characterId,
        x: spot.x,
        y: spot.y,
        scale: spot.scale,
        facing: 1,
        motion: 'idle',
      })
    }

    const words = page.text.trim()
    return {
      ...base,
      actors,
      holdMs: holdForWords(words),
      lines: words ? [{ id: crypto.randomUUID(), speakerId: null, text: words }] : [],
    }
  })

  return {
    id,
    title: storyTitle(project),
    shots: shots.length > 0 ? shots : [newShot(now)],
    createdAt: now,
    updatedAt: now,
  }
}
