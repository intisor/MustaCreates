import type { Character, Project } from '../types'
import type { Cartoon } from '../lib/cartoon'
import { pictureUrl } from '../lib/blobUrl'
import { timeAgo } from '../lib/format'
import { storyTitle } from '../lib/title'
import { characterLabel } from '../lib/names'
import { suggestedCartoonTitle } from '../lib/cartoon'

type Props = {
  projects: Project[]
  cartoons: Cartoon[]
  characters: Character[]
  onCreateStory: () => void
  onCreateCartoon: () => void
  onOpenStory: (id: string) => void
  onReadStory: (id: string) => void
  onOpenCartoon: (id: string) => void
  onPlayCartoon: (id: string) => void
  onOpenThings: () => void
  onOpenCartoons?: () => void
  /**
   * `home` is the shelf of everything; `stories` is the same screen with the
   * cartoons turned down, so "Stories" on the drawing table has a place to land.
   */
  mode?: 'home' | 'stories'
}

/**
 * The stories-and-cartoons shelf.
 *
 * The drawing table is the front door now, so this page is the place her finished
 * things live: every cartoon, every story, and the doorway to her drawings. It is
 * still deliberately calm — one big action, then a row of what she has made — and
 * the same component serves `#/stories` without a second list to keep in sync.
 */
export default function Shelf({
  projects,
  cartoons,
  characters,
  onCreateStory,
  onCreateCartoon,
  onOpenStory,
  onReadStory,
  onOpenCartoon,
  onPlayCartoon,
  onOpenThings,
  onOpenCartoons,
  mode = 'home',
}: Props) {
  const sortedCartoons = [...cartoons].sort((a, b) => b.updatedAt - a.updatedAt)
  const sortedStories = [...projects].sort((a, b) => b.updatedAt - a.updatedAt)
  const cast = new Map(characters.map((character) => [character.id, character]))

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

  const storyCards = sortedStories.map((project) => {
    const cover = project.coverCharacterId ? cast.get(project.coverCharacterId) : undefined
    const url = pictureUrl(cover ?? {})
    return (
      <div key={project.id} className="home-card story">
        <button type="button" className="home-card-open" onClick={() => onOpenStory(project.id)}>
          <span className="home-art" style={url ? { backgroundImage: `url("${url}")` } : undefined}>
            {!url && <span>{(project.title.trim() || '?').slice(0, 1)}</span>}
          </span>
          <strong>{storyTitle(project)}</strong>
          <small>
            {project.pages.length} {project.pages.length === 1 ? 'page' : 'pages'}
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
  })

  return (
    <div className="home home-one">
      {mode === 'stories' ? (
        <header className="home-hero home-hero-big">
          <span className="hero-kicker">Story shelf</span>
          <h1>Your stories</h1>
          <p>Words and pictures on paper. Tap one to carry on.</p>
          <button type="button" className="hero-cta" onClick={onCreateStory}>
            <span aria-hidden="true">＋</span> New story
          </button>
        </header>
      ) : (
        <header className="home-hero home-hero-big">
          <span className="hero-kicker">Cartoon studio</span>
          <h1>Make a cartoon</h1>
          <p>Tap once. It starts playing, with friends already on stage.</p>
          <button type="button" className="hero-cta" onClick={onCreateCartoon}>
            <span aria-hidden="true">▶</span> Make a cartoon
          </button>
          {characters.length === 0 && (
            <p className="hero-note">Pip and Mika are drawn for you. You can change them later.</p>
          )}
        </header>
      )}

      {mode === 'home' && (
        <section className="cartoon-strip" aria-labelledby="your-cartoons">
          <div className="strip-head">
            <h2 id="your-cartoons">Your cartoons</h2>
            {sortedCartoons.length > 0 && (
              <button type="button" className="link-btn" onClick={onCreateCartoon}>
                ＋ New
              </button>
            )}
          </div>

          {sortedCartoons.length === 0 ? (
            <p className="step-blank">
              Nothing here yet — tap <strong>Make a cartoon</strong> and one is waiting.
            </p>
          ) : (
            <div className="home-row">
              {sortedCartoons.map((cartoon) => (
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
            </div>
          )}
        </section>
      )}

      {mode === 'stories' && (
        <section aria-labelledby="all-stories">
          <div className="strip-head">
            <h2 id="all-stories">All your stories</h2>
          </div>
          {sortedStories.length === 0 ? (
            <p className="step-blank">No stories yet — tap New story and the first page is waiting.</p>
          ) : (
            <div className="home-row">{storyCards}</div>
          )}
        </section>
      )}

      {/* Everything else is optional, and says so by sitting below the cartoons. */}
      <section className="also" aria-labelledby="also-heading">
        <h2 id="also-heading">{mode === 'stories' ? 'Also' : 'Also yours'}</h2>
        <div className="also-row">
          {mode === 'stories' && onOpenCartoons && (
            <button type="button" className="also-card" onClick={onOpenCartoons}>
              <span className="also-art" aria-hidden="true">
                🎬
              </span>
              <span>
                <strong>Your cartoons</strong>
                <small>{cartoons.length} {cartoons.length === 1 ? 'cartoon' : 'cartoons'}</small>
              </span>
            </button>
          )}
          <button type="button" className="also-card" onClick={onOpenThings}>
            <span className="also-art" aria-hidden="true">
              ✎
            </span>
            <span>
              <strong>Your drawings</strong>
              <small>
                {characters.length} {characters.length === 1 ? 'person' : 'people'}
                {projects.length > 0 && ` · ${projects.length} ${projects.length === 1 ? 'story' : 'stories'}`}
              </small>
            </span>
          </button>
          {mode === 'home' && (
            <button type="button" className="also-card" onClick={onCreateStory}>
              <span className="also-art" aria-hidden="true">
                ＋
              </span>
              <span>
                <strong>New story</strong>
                <small>Words and pictures on paper</small>
              </span>
            </button>
          )}
        </div>

        {mode === 'home' && sortedStories.length > 0 && (
          <div className="home-row story-row">{storyCards.slice(0, 6)}</div>
        )}
      </section>
    </div>
  )
}
