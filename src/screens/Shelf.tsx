import { useState, type ReactNode } from 'react'
import type { Character, Project } from '../types'
import type { Cartoon } from '../lib/cartoon'
import type { Move } from '../lib/motions'
import { pictureUrl } from '../lib/blobUrl'
import { timeAgo } from '../lib/format'
import { storyTitle } from '../lib/title'
import { characterLabel } from '../lib/names'
import { suggestedCartoonTitle } from '../lib/cartoon'

type Props = {
  projects: Project[]
  cartoons: Cartoon[]
  characters: Character[]
  moves: Move[]
  onCreateStory: () => void
  onCreateCartoon: () => void
  onNewCharacter: () => void
  onOpenStory: (id: string) => void
  onReadStory: (id: string) => void
  onOpenCartoon: (id: string) => void
  onPlayCartoon: (id: string) => void
  onOpenThings: () => void
}

/** A numbered stage of the flow, so the page reads top to bottom. */
function Step({
  n,
  title,
  hint,
  action,
  children,
}: {
  n: number
  title: string
  hint: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <section className="step" aria-labelledby={`step-${n}`}>
      <div className="step-head">
        <span className="step-num" aria-hidden="true">
          {n}
        </span>
        <div className="step-copy">
          <h2 id={`step-${n}`}>{title}</h2>
          <p>{hint}</p>
        </div>
      </div>
      <div className="step-body">{children}</div>
      {action && <div className="step-action">{action}</div>}
    </section>
  )
}

/**
 * The whole app, top to bottom.
 *
 * It used to be four tabs, and she had to know which one held the thing she wanted.
 * Now the page is the order she actually works in: make a character, make a story,
 * make a cartoon, and see everything she has drawn in one place at the end. The
 * bottom bar only jumps, it does not hold the app.
 */
export default function Shelf({
  projects,
  cartoons,
  characters,
  moves,
  onCreateStory,
  onCreateCartoon,
  onNewCharacter,
  onOpenStory,
  onReadStory,
  onOpenCartoon,
  onPlayCartoon,
  onOpenThings,
}: Props) {
  const sortedStories = [...projects].sort((a, b) => b.updatedAt - a.updatedAt)
  const sortedCartoons = [...cartoons].sort((a, b) => b.updatedAt - a.updatedAt)
  const cast = new Map(characters.map((character) => [character.id, character]))
  const [moreCast, setMoreCast] = useState(false)
  const shownCast = moreCast ? characters : characters.slice(0, 6)

  const coverOf = (project: Project) => {
    const cover = project.coverCharacterId ? cast.get(project.coverCharacterId) : undefined
    return pictureUrl(cover ?? {})
  }

  const nameOf = (cartoon: Cartoon) => {
    const shot = cartoon.shots[0]
    const names = shot
      ? shot.actors.map((actor, index) => {
          const character = cast.get(actor.characterId)
          return character ? characterLabel(character, index) : ''
        })
      : []
    return suggestedCartoonTitle(cartoon, names)
  }

  return (
    <div className="home">
      <header className="home-hero">
        <h1>Make something today</h1>
        <p>Draw who you like, give her a story, then watch her move. Start at number 1.</p>
      </header>

      {/* 1. Who is in it ---------------------------------------------------- */}
      <Step
        n={1}
        title="Draw someone"
        hint="Snap a drawing on paper, or draw with a finger. We cut her out for you."
        action={
          characters.length > 0 ? (
            <button className="btn btn-ghost btn-sm" onClick={onOpenThings}>
              See everyone →
            </button>
          ) : undefined
        }
      >
        <div className="who-row">
          {shownCast.map((character, index) => {
            const url = pictureUrl(character)
            return (
              <button
                key={character.id}
                type="button"
                className="who-chip"
                onClick={onOpenThings}
                title={`${characterLabel(character, index)} — tap to change her`}
              >
                <span className="who-art">
                  {url ? <img src={url} alt="" /> : <span>{characterLabel(character, index).slice(0, 1)}</span>}
                </span>
                <span className="who-name">{characterLabel(character, index)}</span>
              </button>
            )
          })}
          <button type="button" className="who-chip add" onClick={onNewCharacter}>
            <span className="who-art">＋</span>
            <span className="who-name">{characters.length === 0 ? 'Draw the first' : 'New person'}</span>
          </button>
          {characters.length > 6 && !moreCast && (
            <button type="button" className="who-chip more" onClick={() => setMoreCast(true)}>
              <span className="who-art">…</span>
              <span className="who-name">{characters.length - 6} more</span>
            </button>
          )}
        </div>
      </Step>

      {/* 2. A story --------------------------------------------------------- */}
      <Step
        n={2}
        title="Tell a story"
        hint="One page at a time, with big pictures. Print it when you are done."
        action={
          <button className="btn btn-ghost btn-sm" onClick={onCreateStory}>
            ＋ New story
          </button>
        }
      >
        {sortedStories.length === 0 ? (
          <p className="step-blank">
            No stories yet. Tap <strong>New story</strong> and page one is waiting.
          </p>
        ) : (
          <div className="home-row">
            {sortedStories.slice(0, 4).map((project) => {
              const url = coverOf(project)
              return (
                <div key={project.id} className="home-card story">
                  <button type="button" className="home-card-open" onClick={() => onOpenStory(project.id)}>
                    <span
                      className="home-art"
                      style={url ? { backgroundImage: `url("${url}")` } : undefined}
                    >
                      {!url && <span>{(project.title.trim() || '?').slice(0, 1)}</span>}
                    </span>
                    <strong>{storyTitle(project)}</strong>
                    <small>
                      {project.pages.length} {project.pages.length === 1 ? 'page' : 'pages'} ·{' '}
                      {timeAgo(project.updatedAt)}
                    </small>
                  </button>
                  <button
                    type="button"
                    className="home-play"
                    onClick={() => onReadStory(project.id)}
                    aria-label={`Read ${storyTitle(project)}`}
                  >
                    ▶ Read
                  </button>
                </div>
              )
            })}
            {sortedStories.length > 4 && (
              <a className="home-more" href="#/stories">
                {sortedStories.length - 4} more →
              </a>
            )}
          </div>
        )}
      </Step>

      {/* 3. A cartoon ------------------------------------------------------- */}
      <Step
        n={3}
        title="Make a cartoon"
        hint="Put her on a stage, pick a place, and let her move and talk."
        action={
          <button className="btn btn-ghost btn-sm" onClick={onCreateCartoon}>
            ＋ New cartoon
          </button>
        }
      >
        {characters.length === 0 ? (
          <p className="step-blank">
            A cartoon needs someone in it. Draw her at number 1 and come back.
          </p>
        ) : sortedCartoons.length === 0 ? (
          <p className="step-blank">
            Tap <strong>New cartoon</strong> — it opens already alive, with your cast on
            stage.
          </p>
        ) : (
          <div className="home-row">
            {sortedCartoons.slice(0, 4).map((cartoon) => (
              <div key={cartoon.id} className="home-card cartoon">
                <button
                  type="button"
                  className="home-card-open"
                  onClick={() => onOpenCartoon(cartoon.id)}
                >
                  <span className="home-art cartoon-art">
                    <span aria-hidden="true">🎬</span>
                  </span>
                  <strong>{nameOf(cartoon)}</strong>
                  <small>
                    {cartoon.shots.length} {cartoon.shots.length === 1 ? 'scene' : 'scenes'} ·{' '}
                    {timeAgo(cartoon.updatedAt)}
                  </small>
                </button>
                <button
                  type="button"
                  className="home-play"
                  onClick={() => onPlayCartoon(cartoon.id)}
                  aria-label={`Play ${nameOf(cartoon)}`}
                >
                  ▶ Play
                </button>
              </div>
            ))}
            {sortedCartoons.length > 4 && (
              <a className="home-more" href="#/cartoons">
                {sortedCartoons.length - 4} more →
              </a>
            )}
          </div>
        )}
      </Step>

      {/* 4. Everything she has made ---------------------------------------- */}
      <Step
        n={4}
        title="Your things"
        hint="Every drawing lives here: people, things, places, moves and kept scenes."
      >
        <button type="button" className="things-open" onClick={onOpenThings}>
          <span className="things-open-art" aria-hidden="true">
            ✦
          </span>
          <span>
            <strong>Open your things</strong>
            <small>
              {characters.length} {characters.length === 1 ? 'person' : 'people'} ·{' '}
              {moves.length} {moves.length === 1 ? 'move' : 'moves'} · {cartoons.length}{' '}
              {cartoons.length === 1 ? 'cartoon' : 'cartoons'}
            </small>
          </span>
          <span className="things-open-go" aria-hidden="true">
            →
          </span>
        </button>
      </Step>
    </div>
  )
}
