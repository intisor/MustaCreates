import type { Character, Backdrop, Prop } from '../types'
import type { SavedScene } from '../lib/cartoon'
import type { Move } from '../lib/motions'
import { moveHint, moveLength } from '../lib/motions'
import { blobUrl, pictureUrl } from '../lib/blobUrl'
import { backgroundByName } from '../lib/scene'
import { characterLabel } from '../lib/names'

type Props = {
  characters: Character[]
  props: Prop[]
  backdrops: Backdrop[]
  moves: Move[]
  savedScenes: SavedScene[]
  onOpenPerson: (id: string) => void
  onCreatePerson: () => void
  onCreateProp: () => void
  onOpenProp: (id: string) => void
  onDeleteProp: (id: string) => void
  onCreateBackdrop: () => void
  onOpenBackdrop: (id: string) => void
  onDeleteBackdrop: (id: string) => void
  onCreateMove: () => void
  onOpenMove: (id: string) => void
  onDeleteMove: (id: string) => void
  onDeleteScene: (id: string) => void
}

/** One group of drawings, with the button that adds another. */
function Group({
  id,
  title,
  hint,
  count,
  children,
}: {
  id: string
  title: string
  hint: string
  count: number
  children: React.ReactNode
}) {
  return (
    <section className="things-group" aria-labelledby={id}>
      <div className="things-group-head">
        <h2 id={id}>{title}</h2>
        <span className="things-count">{count}</span>
      </div>
      <p className="hint">{hint}</p>
      {children}
    </section>
  )
}

/**
 * Everything she has drawn, in one scroll.
 *
 * This used to be three tabs, then five. A tab bar asks a child to know where a
 * thing lives before she can look for it; a page with headings lets her just scroll
 * until she sees it. Each group ends with its own "make one" card, so wherever she
 * is, the next step is at the end of the row she is already looking at.
 */
export default function World({
  characters,
  props,
  backdrops,
  moves,
  savedScenes,
  onOpenPerson,
  onCreatePerson,
  onCreateProp,
  onOpenProp,
  onDeleteProp,
  onCreateBackdrop,
  onOpenBackdrop,
  onDeleteBackdrop,
  onCreateMove,
  onOpenMove,
  onDeleteMove,
  onDeleteScene,
}: Props) {
  return (
    <section className="things">
      <div className="section-head">
        <h1>Your things</h1>
        <p>
          Everything you draw lives here. Draw it once, then use it in any story or
          cartoon.
        </p>
        <a className="btn btn-ghost btn-sm" href="#/">
          ← Back to making
        </a>
      </div>

      <Group
        id="things-people"
        title="People"
        hint="Everyone who can act, talk and dance."
        count={characters.length}
      >
        <div className="things-grid">
          {characters.map((character, index) => {
            const label = characterLabel(character, index)
            const url = pictureUrl(character)
            return (
              <button
                key={character.id}
                type="button"
                className="thing-card"
                onClick={() => onOpenPerson(character.id)}
              >
                <span className="thing-art">{url ? <img src={url} alt="" /> : <span>{label.slice(0, 1)}</span>}</span>
                <span className="thing-name">{label}</span>
              </button>
            )
          })}
          <button type="button" className="thing-card add-card" onClick={onCreatePerson}>
            <span className="thing-art">＋</span>
            <span className="thing-name">New person</span>
          </button>
        </div>
      </Group>

      <Group
        id="things-objects"
        title="Things"
        hint="A tree, a rocket, a cake — anything that sits in a scene."
        count={props.length}
      >
        {props.length === 0 && (
          <p className="things-blank">Nothing here yet. Draw something that stands still.</p>
        )}
        <div className="things-grid">
          {props.map((prop) => {
            const url = pictureUrl(prop)
            return (
              <div key={prop.id} className="thing-card has-drop">
                <button
                  type="button"
                  className="thing-art"
                  onClick={() => onOpenProp(prop.id)}
                  aria-label={`Edit ${prop.name}`}
                >
                  {url ? <img src={url} alt="" /> : <span>{prop.name.slice(0, 1)}</span>}
                </button>
                <span className="thing-name">{prop.name}</span>
                <button
                  type="button"
                  className="thing-drop"
                  aria-label={`Delete ${prop.name}`}
                  onClick={() => onDeleteProp(prop.id)}
                >
                  ✕
                </button>
              </div>
            )
          })}
          <button type="button" className="thing-card add-card" onClick={onCreateProp}>
            <span className="thing-art">＋</span>
            <span className="thing-name">New thing</span>
          </button>
        </div>
      </Group>

      <Group
        id="things-places"
        title="Places"
        hint="A whole backdrop: a forest, a bedroom, the moon."
        count={backdrops.length}
      >
        <div className="things-grid">
          <div className="thing-card built-in">
            <span className="thing-art built-in-art">
              <span>Built in</span>
            </span>
            <span className="thing-name">
              {backgroundByName('paper').label}, {backgroundByName('sky').label},{' '}
              {backgroundByName('night').label}…
            </span>
          </div>
          {backdrops.map((backdrop) => {
            const url = blobUrl(backdrop.image)
            return (
              <div key={backdrop.id} className="thing-card has-drop">
                <button
                  type="button"
                  className="thing-art wide"
                  onClick={() => onOpenBackdrop(backdrop.id)}
                  aria-label={`Edit ${backdrop.name}`}
                >
                  {url ? <img src={url} alt="" /> : <span>{backdrop.name.slice(0, 1)}</span>}
                </button>
                <span className="thing-name">{backdrop.name}</span>
                <button
                  type="button"
                  className="thing-drop"
                  aria-label={`Delete ${backdrop.name}`}
                  onClick={() => onDeleteBackdrop(backdrop.id)}
                >
                  ✕
                </button>
              </div>
            )
          })}
          <button type="button" className="thing-card add-card" onClick={onCreateBackdrop}>
            <span className="thing-art">＋</span>
            <span className="thing-name">New place</span>
          </button>
        </div>
      </Group>

      <Group
        id="things-moves"
        title="Moves"
        hint="A little routine — hop, hop, spin — that any character can do."
        count={moves.length}
      >
        {moves.length === 0 && (
          <p className="things-blank">No moves yet. Make one and any character can do it.</p>
        )}
        <div className="things-grid">
          {moves.map((move) => (
            <div key={move.id} className="thing-card has-drop">
              <button
                type="button"
                className="thing-art move-art"
                onClick={() => onOpenMove(move.id)}
                aria-label={`Edit ${move.name}`}
              >
                <span className="move-glyph">↻</span>
                <span className="move-secs">{(moveLength(move) / 1000).toFixed(1)}s</span>
              </button>
              <span className="thing-name">{move.name || moveHint(move)}</span>
              <button
                type="button"
                className="thing-drop"
                aria-label={`Delete ${move.name || 'this move'}`}
                onClick={() => onDeleteMove(move.id)}
              >
                ✕
              </button>
            </div>
          ))}
          <button type="button" className="thing-card add-card" onClick={onCreateMove}>
            <span className="thing-art">＋</span>
            <span className="thing-name">New move</span>
          </button>
        </div>
      </Group>

      <Group
        id="things-scenes"
        title="Kept scenes"
        hint="A stage you built and saved — cast, place and words — ready to use again."
        count={savedScenes.length}
      >
        {savedScenes.length === 0 ? (
          <p className="things-blank">
            Build a scene in a cartoon, then tap <strong>Keep this scene</strong>. It turns up
            here.
          </p>
        ) : (
          <div className="things-grid">
            {savedScenes.map((scene) => (
              <div key={scene.id} className="thing-card has-drop">
                <span className="thing-art scene-art">
                  <span className="scene-glyph">★</span>
                  <span className="scene-count">
                    {scene.actors.length}{' '}
                    {scene.actors.length === 1 ? 'person' : 'people'}
                  </span>
                </span>
                <span className="thing-name">{scene.name}</span>
                <button
                  type="button"
                  className="thing-drop"
                  aria-label={`Delete ${scene.name}`}
                  onClick={() => onDeleteScene(scene.id)}
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
      </Group>
    </section>
  )
}
