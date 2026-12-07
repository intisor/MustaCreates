import { useState } from 'react'
import type { Backdrop, Prop } from '../types'
import type { SavedScene } from '../lib/cartoon'
import type { Move } from '../lib/motions'
import { moveHint, moveLength } from '../lib/motions'
import { blobUrl, pictureUrl } from '../lib/blobUrl'
import { backgroundByName } from '../lib/scene'
import { characterLabel } from '../lib/names'
import type { Character } from '../types'

type Props = {
  characters: Character[]
  props: Prop[]
  backdrops: Backdrop[]
  moves: Move[]
  savedScenes: SavedScene[]
  /** Which tab to open on, so #/world?tab=moves lands where she was sent. */
  initialTab?: Tab
  onOpenPerson: (id: string) => void
  onCreateProp: () => void
  onOpenProp: (id: string) => void
  onDeleteProp: (id: string) => void
  onCreateBackdrop: () => void
  onOpenBackdrop: (id: string) => void
  onDeleteBackdrop: (id: string) => void
  onCreateMove: () => void
  onOpenMove: (id: string) => void
  onDeleteMove: (id: string) => void
  onUseScene: (scene: SavedScene) => void
  onDeleteScene: (id: string) => void
}

type Tab = 'people' | 'things' | 'places' | 'moves' | 'scenes'

/**
 * Her world in one place: the people she drew, the things she drew, and the places
 * she drew. The same screen answers "what have I made?" and "what can I put in a
 * scene?", which is why it is one tabbed page rather than three separate ones.
 */
export default function World({
  characters,
  props,
  backdrops,
  moves,
  savedScenes,
  initialTab = 'people',
  onOpenPerson,
  onCreateProp,
  onOpenProp,
  onDeleteProp,
  onCreateBackdrop,
  onOpenBackdrop,
  onDeleteBackdrop,
  onCreateMove,
  onOpenMove,
  onDeleteMove,
  onUseScene,
  onDeleteScene,
}: Props) {
  const [tab, setTab] = useState<Tab>(initialTab)

  return (
    <section>
      <div className="section-head">
        <h1>Her world</h1>
        <p>
          Everyone and everything she draws lives here. Draw once, then use it in any story
          or cartoon.
        </p>
      </div>

      <div className="world-tabs" role="tablist" aria-label="Parts of her world">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'people'}
          className={tab === 'people' ? 'on' : ''}
          onClick={() => setTab('people')}
        >
          People <span>{characters.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'things'}
          className={tab === 'things' ? 'on' : ''}
          onClick={() => setTab('things')}
        >
          Things <span>{props.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'places'}
          className={tab === 'places' ? 'on' : ''}
          onClick={() => setTab('places')}
        >
          Places <span>{backdrops.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'moves'}
          className={tab === 'moves' ? 'on' : ''}
          onClick={() => setTab('moves')}
        >
          Moves <span>{moves.length}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'scenes'}
          className={tab === 'scenes' ? 'on' : ''}
          onClick={() => setTab('scenes')}
        >
          Scenes <span>{savedScenes.length}</span>
        </button>
      </div>

      {tab === 'people' && (
        <>
          <div className="cast-grid">
            {characters.map((character, index) => {
              const url = pictureUrl(character)
              const label = characterLabel(character, index)
              return (
                <button
                  key={character.id}
                  type="button"
                  className="cast-card world-card"
                  onClick={() => onOpenPerson(character.id)}
                >
                  <div className="cast-art">
                    {url ? <img src={url} alt="" /> : <span>{label.slice(0, 1).toUpperCase()}</span>}
                  </div>
                  <strong>{label}</strong>
                  <span className="cast-trait">
                    {character.powers || character.notes || 'Tap to add details'}
                  </span>
                </button>
              )
            })}
            <a className="cast-card add" href="#/cast">
              <div className="cast-art add-art">+</div>
              <strong>New person</strong>
              <span className="cast-trait">Draw it, snap it, cut it out</span>
            </a>
          </div>
        </>
      )}

      {tab === 'things' && (
        <>
          {props.length === 0 && (
            <p className="hint center world-blank">
              No things yet. A tree, a rocket, a cake — anything that sits in a scene.
            </p>
          )}
          <div className="world-grid">
            {props.map((prop) => {
              const url = pictureUrl(prop)
              return (
                <div key={prop.id} className="world-card thing">
                  <button
                    type="button"
                    className="world-art"
                    onClick={() => onOpenProp(prop.id)}
                    aria-label={`Edit ${prop.name}`}
                  >
                    {url ? <img src={url} alt="" /> : <span>{prop.name.slice(0, 1)}</span>}
                  </button>
                  <span className="world-name">{prop.name}</span>
                  <button
                    type="button"
                    className="world-drop"
                    aria-label={`Delete ${prop.name}`}
                    onClick={() => onDeleteProp(prop.id)}
                  >
                    ✕
                  </button>
                </div>
              )
            })}
            <button type="button" className="world-card add-thing" onClick={onCreateProp}>
              <div className="world-art">+</div>
              <span className="world-name">New thing</span>
            </button>
          </div>
        </>
      )}

      {tab === 'moves' && (
        <>
          {moves.length === 0 && (
            <p className="hint center world-blank">
              No moves yet. A move is a little routine — hop, hop, spin — that any
              character can do.
            </p>
          )}
          <div className="world-grid">
            {moves.map((move) => (
              <div key={move.id} className="world-card move-card">
                <button
                  type="button"
                  className="world-art move-art"
                  onClick={() => onOpenMove(move.id)}
                  aria-label={`Edit ${move.name}`}
                >
                  <span className="move-glyph">↻</span>
                  <span className="move-secs">{(moveLength(move) / 1000).toFixed(1)}s</span>
                </button>
                <span className="world-name">{move.name || moveHint(move)}</span>
                <button
                  type="button"
                  className="world-drop"
                  aria-label={`Delete ${move.name || 'this move'}`}
                  onClick={() => onDeleteMove(move.id)}
                >
                  ✕
                </button>
              </div>
            ))}
            <button type="button" className="world-card add-move" onClick={onCreateMove}>
              <div className="world-art">+</div>
              <span className="world-name">New move</span>
            </button>
          </div>
        </>
      )}

      {tab === 'scenes' && (
        <>
          {savedScenes.length === 0 && (
            <p className="hint center world-blank">
              No kept scenes yet. Build a scene in a cartoon, then tap “Keep this scene” —
              it turns up here, ready to use again.
            </p>
          )}
          <div className="world-grid">
            {savedScenes.map((scene) => (
              <div key={scene.id} className="world-card scene-card">
                <button
                  type="button"
                  className="world-art scene-art"
                  onClick={() => onUseScene(scene)}
                  aria-label={`Use ${scene.name}`}
                >
                  <span className="scene-glyph">★</span>
                  <span className="scene-count">
                    {scene.actors.length === 1 ? '1' : scene.actors.length} {scene.actors.length === 1 ? 'person' : 'people'}
                  </span>
                </button>
                <span className="world-name">{scene.name}</span>
                <button
                  type="button"
                  className="world-drop"
                  aria-label={`Delete ${scene.name}`}
                  onClick={() => onDeleteScene(scene.id)}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
          <p className="hint">
            To use one, open a cartoon, pick an empty scene, and it appears beside the
            starters. Keep a scene from the cartoon editor with “Keep this scene”.
          </p>
        </>
      )}

      {tab === 'places' && (
        <>
          {backdrops.length === 0 && (
            <p className="hint center world-blank">
              No places of your own yet. Draw one and it joins Paper, Sky, Night and the rest.
            </p>
          )}
          <div className="world-grid">
            <div className="world-card place built-in">
              <div className="world-art built-in-art">
                <span>Built in</span>
              </div>
              <span className="world-name">
                {backgroundByName('paper').label}, {backgroundByName('sky').label},{' '}
                {backgroundByName('night').label}…
              </span>
            </div>
            {backdrops.map((backdrop) => {
              const url = blobUrl(backdrop.image)
              return (
                <div key={backdrop.id} className="world-card place">
                  <button
                    type="button"
                    className="world-art"
                    onClick={() => onOpenBackdrop(backdrop.id)}
                    aria-label={`Edit ${backdrop.name}`}
                  >
                    {url ? <img src={url} alt="" /> : <span>{backdrop.name.slice(0, 1)}</span>}
                  </button>
                  <span className="world-name">{backdrop.name}</span>
                  <button
                    type="button"
                    className="world-drop"
                    aria-label={`Delete ${backdrop.name}`}
                    onClick={() => onDeleteBackdrop(backdrop.id)}
                  >
                    ✕
                  </button>
                </div>
              )
            })}
            <button type="button" className="world-card add-place" onClick={onCreateBackdrop}>
              <div className="world-art">+</div>
              <span className="world-name">New place</span>
            </button>
          </div>
        </>
      )}
    </section>
  )
}
