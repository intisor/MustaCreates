import type { Character } from '../types'
import type { Scene } from '../lib/scene'
import { backgroundByName, sceneTitle } from '../lib/scene'
import { pictureUrl } from '../lib/blobUrl'
import { timeAgo } from '../lib/format'

type Props = {
  scenes: Scene[]
  characters: Character[]
  onCreate: () => void
  onOpen: (id: string) => void
}

/**
 * The cartoon shelf: one card per scene, newest first.
 *
 * A card previews the scene's own background and leading character, so a
 * half-finished cartoon is still recognisable at a glance. Cards are buttons,
 * so the whole card opens it; deleting lives inside the editor where there is
 * room to be sure.
 */
export default function Cartoons({ scenes, characters, onCreate, onOpen }: Props) {
  const byId = new Map(characters.map((character) => [character.id, character]))
  const sorted = [...scenes].sort((a, b) => b.updatedAt - a.updatedAt)

  return (
    <section>
      <div className="section-head">
        <h1>Cartoons</h1>
        <p>
          Put your characters on a stage, give them a background and a motion, then let them talk.
          Everything moves here.
        </p>
      </div>

      {characters.length === 0 && (
        <div className="cartoon-blank">
          <span className="cartoon-blank-mark" aria-hidden="true">
            🎬
          </span>
          <p>Cartoons need a cast. Draw or photograph a character first, then come back here.</p>
          <a className="btn btn-primary" href="#/cast">
            Make a character
          </a>
        </div>
      )}

      <div className="cartoon-grid">
        {sorted.map((scene) => {
          const background = backgroundByName(scene.background)
          const lead = scene.actors[0] ? byId.get(scene.actors[0].characterId) : undefined
          const url = pictureUrl(lead ?? {})
          return (
            <button
              key={scene.id}
              type="button"
              className="cartoon-card"
              onClick={() => onOpen(scene.id)}
              aria-label={`Open ${sceneTitle(scene)}`}
            >
              <span className="cartoon-preview" style={{ background: background.css }}>
                {url ? (
                  <img src={url} alt="" />
                ) : (
                  <span className="cartoon-preview-empty" aria-hidden="true">
                    ✦
                  </span>
                )}
                {scene.words.trim() && <span className="cartoon-preview-bubble">…</span>}
              </span>
              <span className="story-meta">
                <strong>{sceneTitle(scene)}</strong>
                <span>
                  {scene.actors.length} {scene.actors.length === 1 ? 'character' : 'characters'} ·{' '}
                  {timeAgo(scene.updatedAt)}
                </span>
              </span>
            </button>
          )
        })}

        <button className="cartoon-card new" onClick={onCreate}>
          <span className="new-plus">+</span>
          <strong>New cartoon</strong>
          <span>Start with a stage</span>
        </button>
      </div>

      {sorted.length === 0 && characters.length > 0 && (
        <p className="hint center">No cartoons yet. Tap “New cartoon” to put your cast on a stage.</p>
      )}
    </section>
  )
}
