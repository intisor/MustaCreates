/**
 * Making the video.
 *
 * The frames come from `renderCartoonFrame`, the same painter the editor and the
 * player use, at 1080 x 1080. So the film is exactly the cartoon she watched, not
 * a second version of it.
 *
 * Two paths, in this order:
 *
 * 1. **Video.** The canvas is captured at 30 fps and recorded. MP4 is asked for
 *    first; WebM is the fallback when the browser cannot record MP4.
 * 2. **Pictures.** If this browser cannot record video at all, every shot becomes
 *    one panel of a tall PNG. A picture always opens in WhatsApp, so she can still
 *    send her cartoon.
 */

import type { Character } from '../types'
import type { Cartoon, Shot } from '../lib/cartoon'
import { cartoonDuration, cartoonTitle } from '../lib/cartoon'
import type { Move } from '../lib/motions'
import {
  MOVIE_BITRATE,
  MOVIE_FPS,
  MOVIE_SIZE,
  movieFileName,
  movieFormats,
  stripFileName,
} from '../lib/movie'
import { fitText } from '../lib/wrap'
import { shareOrDownload } from '../lib/files'
import { ActorAssets, type ActorAsset } from './actorAssets'
import { makeScratch, renderCartoonFrame, renderShot } from './cartoonRender'

const FONT = '"Segoe UI", ui-rounded, system-ui, -apple-system, sans-serif'

export type MovieKind = 'video' | 'pictures'

/**
 * The screen went away before the film was finished.
 *
 * A recorder paints its frames from `requestAnimationFrame`, and a hidden page
 * never gets one. Without this the button sat on "Making… 0%" for ever and said
 * nothing, so the player can now say "keep this screen open" instead.
 */
export const HIDDEN_SCREEN = 'HiddenScreenError'

function hiddenScreen(): Error {
  const error = new Error('The screen went away before the movie was finished.')
  error.name = HIDDEN_SCREEN
  return error
}

type Lookup = (characterId: string) => ActorAsset | undefined

type Loaded = {
  bank: ActorAssets
  lookup: Lookup
}

/** Every drawing, cut out once. A movie must not rebuild bones on each frame. */
async function load(characters: Character[]): Promise<Loaded> {
  const bank = new ActorAssets()
  const layouts = new Map<string, ActorAsset>()
  await Promise.all(
    characters.map(async (character) => {
      layouts.set(character.id, await bank.asset(character))
    }),
  )
  return { bank, lookup: (characterId) => layouts.get(characterId) }
}

/**
 * Records one take.
 *
 * The clock is real time, because a recorder records real time: each frame is
 * painted at the moment it happens, so the film lasts as long as the cartoon and
 * progress is honest. Rendering is fast enough to keep up; if a slow phone drops a
 * frame, the video is still the right length.
 */
function record(
  cartoon: Cartoon,
  lookup: Lookup,
  moves: Map<string, Move>,
  mime: string,
  onProgress?: (fraction: number) => void,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const canvas = document.createElement('canvas')
    canvas.width = MOVIE_SIZE
    canvas.height = MOVIE_SIZE
    const ctx = canvas.getContext('2d')
    if (!ctx) {
      reject(new Error('Canvas is not available.'))
      return
    }
    const scratch = makeScratch()
    const total = Math.max(1, cartoonDuration(cartoon))
    const stream = canvas.captureStream(MOVIE_FPS)
    const stopTracks = () => stream.getTracks().forEach((track) => track.stop())

    let recorder: MediaRecorder
    try {
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: MOVIE_BITRATE })
    } catch (error) {
      stopTracks()
      reject(error)
      return
    }

    const chunks: Blob[] = []
    let settled = false
    const stopWatching = () => document.removeEventListener('visibilitychange', watchScreen)
    const fail = (error: Error) => {
      if (settled) return
      settled = true
      stopWatching()
      stopTracks()
      reject(error)
    }
    // A phone can lock or slide another app over this one mid-film. Stop with a
    // clear reason instead of waiting for frames that will never come.
    const watchScreen = () => {
      if (document.visibilityState === 'hidden') fail(hiddenScreen())
    }
    document.addEventListener('visibilitychange', watchScreen)

    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    recorder.onerror = () => fail(new Error('The video recorder failed.'))
    recorder.onstop = () => {
      if (settled) return
      settled = true
      stopWatching()
      stopTracks()
      resolve(new Blob(chunks, { type: mime.split(';')[0] }))
    }

    // Paint the first frame before recording, so the film never opens on black.
    renderCartoonFrame(ctx, MOVIE_SIZE, cartoon, lookup, scratch, 0, { moves })
    recorder.start(250)

    const started = performance.now()
    const tick = () => {
      const elapsed = performance.now() - started
      renderCartoonFrame(ctx, MOVIE_SIZE, cartoon, lookup, scratch, Math.min(total, elapsed), {
        moves,
      })
      onProgress?.(Math.min(1, elapsed / total))
      // A short tail, so the last frame is not cut off by the stop.
      if (elapsed >= total + 150) {
        try {
          recorder.stop()
        } catch (error) {
          fail(error instanceof Error ? error : new Error('The video recorder failed.'))
        }
        return
      }
      requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
}

/**
 * One tall picture: the title, then every shot in order, then the credit.
 *
 * The fallback that still works when a phone cannot record video. It is also the
 * nicer thing to print, so it is worth having even when the video works.
 */
async function cartoonStrip(
  cartoon: Cartoon,
  lookup: Lookup,
  moves: Map<string, Move>,
  title: string,
): Promise<Blob> {
  const margin = 32
  const count = Math.max(1, cartoon.shots.length)
  // Keep the whole strip inside the canvas limits of a phone, whatever its length.
  const panel = Math.max(220, Math.min(640, Math.floor(11000 / count)))
  const width = 640 + margin * 2
  const head = 112
  const foot = 56
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = head + panel * count + foot
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not available.')

  ctx.fillStyle = '#fdf8f0'
  ctx.fillRect(0, 0, canvas.width, canvas.height)

  const measure = (text: string, size: number) => {
    ctx.font = `800 ${size}px ${FONT}`
    return ctx.measureText(text).width
  }
  const fitted = fitText(title, measure, width - margin * 2, 66, [42, 36, 30, 26, 22])
  ctx.fillStyle = '#1b1726'
  ctx.textAlign = 'left'
  ctx.textBaseline = 'top'
  ctx.font = `800 ${fitted.size}px ${FONT}`
  fitted.lines.forEach((line, index) => {
    ctx.fillText(line, margin, 26 + index * fitted.step)
  })

  const scratch = makeScratch()
  cartoon.shots.forEach((shot: Shot, index: number) => {
    const left = (width - panel) / 2
    const top = head + index * panel
    ctx.save()
    ctx.translate(left, top)
    renderShot(ctx, panel, shot, lookup, scratch, 0, { moves })
    ctx.restore()
    ctx.strokeStyle = 'rgba(27, 23, 38, 0.14)'
    ctx.lineWidth = 2
    ctx.strokeRect(left + 1, top + 1, panel - 2, panel - 2)
  })

  ctx.fillStyle = 'rgba(27, 23, 38, 0.6)'
  ctx.font = `700 20px ${FONT}`
  ctx.fillText('Made in MustaCreates', margin, canvas.height - foot + 16)

  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Could not make the picture.'))
    }, 'image/png')
  })
}

/**
 * Makes the cartoon and hands it to the share sheet (or downloads it).
 *
 * Returns what actually happened, so the player can say "Movie ready to send" or
 * "Saved as pictures" instead of pretending both are the same thing.
 */
export async function saveCartoonMovie(
  cartoon: Cartoon,
  characters: Character[],
  moves: Map<string, Move>,
  onProgress?: (fraction: number) => void,
): Promise<MovieKind> {
  // Nothing can be recorded while the page is hidden: no frame is ever painted.
  if (document.visibilityState === 'hidden') throw hiddenScreen()

  const { bank, lookup } = await load(characters)
  const title = cartoonTitle(cartoon)
  try {
    const formats =
      typeof MediaRecorder === 'undefined'
        ? []
        : movieFormats((mime) => MediaRecorder.isTypeSupported(mime))

    for (const format of formats) {
      try {
        const blob = await record(cartoon, lookup, moves, format.mime, onProgress)
        if (blob.size === 0) continue
        await shareOrDownload(blob, movieFileName(title, format.extension), title)
        return 'video'
      } catch (error) {
        // A hidden screen is not a format problem, so do not try the others.
        if (error instanceof Error && error.name === HIDDEN_SCREEN) throw error
        // A browser can claim a format and then refuse it. Ask for the next one.
      }
    }

    onProgress?.(1)
    const strip = await cartoonStrip(cartoon, lookup, moves, title)
    await shareOrDownload(strip, stripFileName(title), title)
    return 'pictures'
  } finally {
    bank.dispose()
  }
}
