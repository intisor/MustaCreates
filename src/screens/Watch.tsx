import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Character } from '../types'
import type { Cartoon } from '../lib/cartoon'
import { cartoonDuration, mainLine, shotAtTime } from '../lib/cartoon'
import { ActorAssets } from '../components/actorAssets'
import { makeScratch, renderCartoonFrame } from '../components/cartoonRender'
import type { Move } from '../lib/motions'
import { navigate } from '../lib/router'
import { useNarration } from '../hooks/useNarration'

type Props = {
  cartoon: Cartoon
  characters: Character[]
  moves?: Move[]
}

/**
 * Watching: the finished cartoon, full screen, playing on its own.
 *
 * The editor is for making; this is for showing. Tap to pause, tap to keep going.
 * Every drawing is loaded once before the clock starts, so the first play does not
 * begin with empty frames.
 */
export default function Watch({ cartoon, characters, moves = [] }: Props) {
  const [playing, setPlaying] = useState(true)
  const [clock, setClock] = useState(0)
  const [ready, setReady] = useState(false)
  const [readingAloud, setReadingAloud] = useState(false)
  const [ended, setEnded] = useState(false)
  /** null when no movie is being made; 0..1 while it is. */
  const [making, setMaking] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const assets = useRef(new ActorAssets())
  // One map for the whole playback: the frame effect must not rebuild it 30 times a
  // second, so it is memoised on the list rather than on the clock.
  const moveIndex = useMemo(() => new Map(moves.map((move) => [move.id, move])), [moves])
  const bank = useRef(new Map<string, Awaited<ReturnType<ActorAssets['asset']>>>())

  const total = Math.max(1, cartoonDuration(cartoon))
  const at = shotAtTime(cartoon, clock)
  const narration = useNarration()
  // The same device voice the story reader uses: no files, no network, works offline.
  const words = mainLine(at.shot)?.text.trim() ?? ''
  const [spoken, setSpoken] = useState(false)

  useEffect(() => {
    const banked = assets.current
    return () => banked.dispose()
  }, [])

  // Load every drawing once; the loop below only paints.
  useEffect(() => {
    let alive = true
    void Promise.all(
      characters.map(async (character) => {
        const asset = await assets.current.asset(character)
        if (alive) bank.current.set(character.id, asset)
      }),
    ).then(() => {
      if (alive) setReady(true)
    })
    return () => {
      alive = false
    }
  }, [characters])

  useEffect(() => {
    if (!ready || !playing) return
    let frame = 0
    let last = performance.now()
    let value = clock
    const tick = (now: number) => {
      const dt = Math.min(0.06, Math.max(0, (now - last) / 1000))
      last = now
      value += dt * 1000
      if (value >= total) {
        setClock(total)
        setEnded(true)
        setPlaying(false)
        return
      }
      setClock(value)
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
    // `clock` is only the starting point: depending on it would restart each tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, playing, total])

  /**
   * "Send my cartoon": records the film, then opens the share sheet.
   *
   * Playback pauses first, so the recording gets the whole phone to itself. A phone
   * that cannot record video gets one tall picture instead, and the note says which
   * one she got — never a silent nothing.
   */
  const share = useCallback(async () => {
    if (making !== null) return
    setPlaying(false)
    narration.stop()
    setReadingAloud(false)
    setNote('')
    setMaking(0)
    try {
      const { saveCartoonMovie } = await import('../components/cartoonMovie')
      const kind = await saveCartoonMovie(cartoon, characters, moveIndex, (fraction) =>
        setMaking(fraction),
      )
      setNote(kind === 'video' ? 'Movie ready to send' : 'Saved as a picture strip')
    } catch (error) {
      // A phone that locked or left this app cannot paint frames. Say so, rather
      // than leaving "Making… 0%" up for ever.
      setNote(
        error instanceof Error && error.name === 'HiddenScreenError'
          ? 'Keep this screen open while it makes the movie.'
          : "Couldn't make the movie. Try again?",
      )
    } finally {
      setMaking(null)
    }
  }, [cartoon, characters, making, moveIndex, narration])

  const restart = useCallback(() => {
    setClock(0)
    setEnded(false)
    setPlaying(true)
    setSpoken(false)
    narration.stop()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Say each shot's line once, as soon as the shot is on screen.
  useEffect(() => {
    if (!readingAloud || !ready) return
    if (!words || spoken) return
    setSpoken(true)
    narration.speak(words)
    // Only the line and the shot matter here, not every clock tick.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [at.index, words, readingAloud, ready])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') navigate('#/cartoons')
      if (event.key === ' ') {
        event.preventDefault()
        if (ended) restart()
        else setPlaying((current) => !current)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ended, restart])

  return (
    <div className="watch" role="dialog" aria-label="Cartoon player">
      <WatchCanvas
        cartoon={cartoon}
        clock={clock}
        ready={ready}
        lookup={(characterId) => bank.current.get(characterId)}
        moves={moveIndex}
      />

      {!ready && <p className="watch-note">Getting ready…</p>}

      {ended && (
        <button type="button" className="watch-again" onClick={restart}>
          ↻ Watch again
        </button>
      )}

      <div className="watch-bar">
        {/* First for the eye, the tab key and the screen reader. */}
        <span className="watch-title">{cartoon.title.trim() || 'My cartoon'}</span>
        <button
          className="watch-back"
          onClick={() => navigate('#/cartoons')}
          aria-label="Back to cartoons"
        >
          ✕
        </button>
        {narration.supported && (
          <button
            type="button"
            className="watch-say"
            aria-pressed={readingAloud}
            aria-label={readingAloud ? 'Stop reading the words' : 'Read the words out loud'}
            onClick={() => {
              if (readingAloud) {
                narration.stop()
                setReadingAloud(false)
                return
              }
              // Start from the words already on screen, then keep up with the shots.
              setReadingAloud(true)
              if (words) {
                setSpoken(true)
                narration.speak(words)
              }
            }}
          >
            {readingAloud ? '🔊' : '🔈'}
          </button>
        )}
        <button
          className="watch-play"
          aria-pressed={playing}
          onClick={() => (ended ? restart() : setPlaying(!playing))}
        >
          {playing ? 'Pause' : ended ? '↻ Again' : 'Play'}
        </button>
        <button
          type="button"
          className="watch-share"
          onClick={() => void share()}
          disabled={making !== null}
          aria-label="Send my cartoon"
        >
          {making !== null ? 'Making…' : 'Share'}
        </button>
      </div>

      <div className="watch-dots" aria-hidden="true">
        {cartoon.shots.map((shot, index) => (
          <span key={shot.id} className={index === at.index ? 'on' : ''} />
        ))}
      </div>

      <p className="watch-hint">
        Shot {at.index + 1} of {cartoon.shots.length} · {Math.round(total / 100) / 10}s
      </p>

      {making !== null && (
        <p className="watch-status" role="status">
          Making your movie… {Math.round(making * 100)}%
        </p>
      )}
      {note && (
        <p className="watch-status" role="status">
          {note}
        </p>
      )}

      <a className="watch-edit" href={`#/cartoon/${cartoon.id}`}>
        Edit this cartoon
      </a>
    </div>
  )
}

type CanvasProps = {
  cartoon: Cartoon
  clock: number
  ready: boolean
  moves: Map<string, Move>
  lookup: (characterId: string) => ReturnType<ActorAssets['asset']> extends Promise<infer T>
    ? T | undefined
    : never
}

/** The frame itself. Kept apart so the player's chrome re-renders cheaply. */
function WatchCanvas({ cartoon, clock, ready, lookup, moves }: CanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const scratch = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    if (!scratch.current) scratch.current = makeScratch()
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, canvas.width, canvas.height)
    if (!ready) return
    renderCartoonFrame(context, canvas.width, cartoon, lookup, scratch.current, clock, {
      moves,
    })
  }, [cartoon, clock, ready, lookup, moves])

  return (
    <canvas
      ref={canvasRef}
      className="watch-canvas"
      width={640}
      height={640}
      aria-label="Cartoon"
    />
  )
}
