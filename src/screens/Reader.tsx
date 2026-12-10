import { useEffect, useState } from 'react'
import type { Character, Project } from '../types'
import { pageStar } from '../lib/pages'
import { pictureUrl } from '../lib/blobUrl'
import { navigate } from '../lib/router'
import { storyTitle } from '../lib/title'
import { useNarration } from '../hooks/useNarration'

type Props = {
  project: Project
  characters: Character[]
  author: string
}

/**
 * Reading mode: the finished story, full screen, one big page at a time.
 *
 * Writing and reading are different moods. This is the reward — big picture, big
 * words, tap to turn. It also works offline, so a parent can read it out loud.
 */
export default function Reader({ project, characters, author }: Props) {
  const byId = new Map(characters.map((character) => [character.id, character]))
  const pages = project.pages.filter((page) => page.text.trim() || page.cast.length > 0)
  const [index, setIndex] = useState(0)
  const total = pages.length + 2 // cover + pages + back
  const narration = useNarration()

  useEffect(() => {
    setIndex(0)
  }, [project.id])

  // Turning the page stops the voice: it should never read the wrong page.
  useEffect(() => {
    narration.stop()
  }, [index, narration.stop])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') setIndex((current) => Math.min(total - 1, current + 1))
      if (event.key === 'ArrowLeft') setIndex((current) => Math.max(0, current - 1))
      // Stories live on the shelf; "/" is the cartoon studio now.
      if (event.key === 'Escape') navigate('#/shelf')
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [total])

  const title = storyTitle(project)
  const authorName = author.trim() || 'Mustaeenah'
  const cover =
    (project.coverCharacterId ? byId.get(project.coverCharacterId) : undefined) ?? characters[0]
  const coverUrl = pictureUrl(cover ?? {})

  const page = index > 0 && index <= pages.length ? pages[index - 1] : null
  const star = page ? byId.get(pageStar(page) ?? '') : undefined
  const starUrl = pictureUrl(star ?? {})

  const next = () => setIndex((current) => Math.min(total - 1, current + 1))
  const back = () => setIndex((current) => Math.max(0, current - 1))

  return (
    <div className="reader" role="region" aria-label={`Reading ${title}`}>
      <div className="reader-bar">
        <button className="icon-btn" onClick={() => navigate('#/shelf')} aria-label="Close the story">
          {'\u2715'}
        </button>
        <span className="reader-progress">
          {/* The cover and the last card are not pages she wrote; count only hers. */}
          {index === 0 ? 'Cover' : index === total - 1 ? 'The end' : `${index} / ${pages.length}`}
        </span>
        <button
          className="icon-btn"
          onClick={() => navigate(`#/story/${project.id}`)}
          aria-label="Edit this story"
        >
          {'\u270E'}
        </button>
      </div>

      {/* Tapping the page turns it; the bar sits above so it never does. */}
      <div className="reader-page" onClick={next}>
        {index === 0 && (
          <div className="reader-cover">
            {coverUrl && <img src={coverUrl} alt={cover ? `${cover.name} on the cover` : ''} />}
            <h1>{title}</h1>
            <p>A story by {authorName}</p>
            <span className="reader-tap">tap to begin</span>
          </div>
        )}

        {page && (
          <>
            <div className="reader-art">
              {starUrl ? (
                <img src={starUrl} alt={star ? star.name : ''} />
              ) : (
                <span className="reader-art-empty" aria-hidden="true">
                  {'\u2726'}
                </span>
              )}
            </div>
            <p
              className="reader-words"
              onClick={(event) => {
                // Scrolling a long page should not also turn it.
                if (event.currentTarget.scrollHeight > event.currentTarget.clientHeight) {
                  event.stopPropagation()
                }
              }}
            >
              {page.text.trim() || '\u2026'}
            </p>

            {/* The phone's own voice: works offline, reads while she follows along. */}
            {narration.supported && page.text.trim() && (
              <button
                className="btn btn-ghost btn-sm reader-say"
                onClick={(event) => {
                  event.stopPropagation()
                  if (narration.reading) narration.stop()
                  else narration.speak(page.text)
                }}
              >
                {narration.reading ? 'Stop reading' : '\u{1F50A} Read to me'}
              </button>
            )}
          </>
        )}

        {index === total - 1 && (
          <div className="reader-cover">
            <h1>The end</h1>
            <p>Made in MustaCreates by {authorName}</p>
            <button
              className="btn btn-primary"
              onClick={(event) => {
                event.stopPropagation()
                setIndex(0)
              }}
            >
              Read it again
            </button>
          </div>
        )}
      </div>

      <div className="reader-controls">
        <button
          className="icon-btn"
          onClick={back}
          disabled={index === 0}
          aria-label="Previous page"
        >
          {'\u2039'}
        </button>
        {/* A dot per page stops being useful past a handful: a bar reads better. */}
        {total <= 9 ? (
          <div className="reader-dots" aria-hidden="true">
            {Array.from({ length: total }, (_, dot) => (
              <span key={dot} className={dot === index ? 'on' : ''} />
            ))}
          </div>
        ) : (
          <div
            className="reader-bar-track"
            role="progressbar"
            aria-valuemin={1}
            aria-valuemax={total}
            aria-valuenow={index + 1}
            aria-label="Reading progress"
          >
            <span style={{ width: `${((index + 1) / total) * 100}%` }} />
          </div>
        )}
        <button
          className="icon-btn"
          onClick={next}
          disabled={index === total - 1}
          aria-label="Next page"
        >
          {'\u203A'}
        </button>
      </div>
    </div>
  )
}
