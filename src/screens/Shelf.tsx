import type { Character, Project } from '../types'
import { pictureUrl } from '../lib/blobUrl'
import { timeAgo } from '../lib/format'
import { storyTitle } from '../lib/title'

type Props = {
  projects: Project[]
  characters: Character[]
  onCreate: () => void
  onNewCharacter: () => void
  onOpen: (id: string) => void
  onRead: (id: string) => void
}

export default function Shelf({
  projects,
  characters,
  onCreate,
  onNewCharacter,
  onOpen,
  onRead,
}: Props) {
  const cast = new Map(characters.map((character) => [character.id, character]))
  const sorted = [...projects].sort((a, b) => b.updatedAt - a.updatedAt)
  const firstRun = sorted.length === 0 && characters.length === 0

  return (
    <section>
      <div className="hero">
        <h1>What are we making today?</h1>
        <p>Snap a drawing to make a character sticker, then write her storybook and print it.</p>
      </div>

      {/* The very first thing she sees should be a way in, not an empty list. */}
      {firstRun && (
        <div className="first-run">
          <div className="first-run-steps">
            <div className="first-run-step">
              <span className="first-run-num">1</span>
              <strong>Draw someone</strong>
              <span>On paper or on the screen. We cut her out for you.</span>
            </div>
            <div className="first-run-step">
              <span className="first-run-num">2</span>
              <strong>Write her story</strong>
              <span>One page at a time, with big pictures.</span>
            </div>
            <div className="first-run-step">
              <span className="first-run-num">3</span>
              <strong>Read it or share it</strong>
              <span>Send pictures to the family chat.</span>
            </div>
          </div>
          <button className="btn btn-primary first-run-go" onClick={onNewCharacter}>
            Draw our first character
          </button>
        </div>
      )}

      <div className="story-grid">
        {sorted.map((project) => {
          const cover = project.coverCharacterId ? cast.get(project.coverCharacterId) : undefined
          const url = pictureUrl(cover ?? {})
          const initial = (project.title.trim() || '?').slice(0, 1).toUpperCase()
          return (
            <div key={project.id} className="story-slot">
              <button className="story-card" onClick={() => onOpen(project.id)}>
                <div
                  className="story-cover"
                  style={url ? { backgroundImage: `url("${url}")` } : undefined}
                >
                  {!url && <span className="story-cover-fallback">{initial}</span>}
                </div>
                <div className="story-meta">
                  <strong>{storyTitle(project)}</strong>
                  <span>
                    {project.pages.length} {project.pages.length === 1 ? 'page' : 'pages'} · {timeAgo(project.updatedAt)}
                  </span>
                </div>
              </button>
              <button
                className="story-read"
                onClick={() => onRead(project.id)}
                aria-label={`Read ${project.title.trim() || 'this story'}`}
              >
                ▶ Read
              </button>
            </div>
          )
        })}

        <button className="story-card new" onClick={onCreate}>
          <span className="new-plus">+</span>
          <strong>New story</strong>
          <span>Start with page one</span>
        </button>
      </div>

      {sorted.length === 0 && !firstRun && (
        <p className="hint center">
          No stories yet. Your characters are in the Cast — tap “New story” to use them.
        </p>
      )}
    </section>
  )
}
