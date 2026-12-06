import { useRef, useState, type CSSProperties } from 'react'
import type { Character } from '../types'
import {
  BACKGROUNDS,
  SCENE_MOTIONS,
  addActor,
  backgroundByName,
  clamp01,
  moveActor,
  removeActor,
  sceneTitle,
  sceneWords,
  type Actor,
  type Scene,
} from '../lib/scene'
import { readRig } from '../lib/rig'
import { pictureUrl } from '../lib/blobUrl'
import { navigate } from '../lib/router'
import SceneStage from '../components/SceneStage'
import AutoTextarea from '../components/AutoTextarea'

type Props = {
  scene: Scene
  characters: Character[]
  onChange: (scene: Scene) => void
  onDelete: () => void
}

/**
 * The cartoon studio: one stage, its cast, and the words in the bubble.
 *
 * The scene itself is tiny (ids, positions, motion names), so every edit is a
 * plain object update and the app's existing autosave takes care of storage.
 * The animation clock lives in `SceneStage`; this screen only decides what is
 * on stage and where.
 */
export default function CartoonEditor({ scene, characters, onChange, onDelete }: Props) {
  const byId = new Map(characters.map((character) => [character.id, character]))
  const [selectedId, setSelectedId] = useState<string | null>(scene.actors[0]?.id ?? null)
  const [playing, setPlaying] = useState(true)
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null)

  const update = (next: Scene) => onChange({ ...next, updatedAt: Date.now() })
  const patch = (part: Partial<Scene>) => onChange({ ...scene, ...part, updatedAt: Date.now() })

  const selected = scene.actors.find((actor) => actor.id === selectedId) ?? null
  const background = backgroundByName(scene.background)
  const words = sceneWords(scene)
  const speaker = scene.actors.find((actor) => actor.id === scene.speakerId) ?? null

  const nameOf = (actor: Actor) => {
    const character = byId.get(actor.characterId)
    return character?.name.trim() || 'Unnamed'
  }

  const addCharacter = (character: Character) => {
    const next = addActor(scene, character.id, Boolean(readRig(character.rig)), crypto.randomUUID())
    update(next)
    setSelectedId(next.actors[next.actors.length - 1].id)
  }

  const bubbleStyle: CSSProperties = speaker
    ? {
        left: `${speaker.x * 100}%`,
        // Just above the drawing's head, and never off the top of the stage.
        top: `${Math.min(0.82, Math.max(0.18, speaker.y - speaker.scale * 0.98)) * 100}%`,
      }
    : { left: '50%', top: '16%' }

  return (
    <div className="cartoon-editor">
      <div className="editor-top">
        <button className="back-link" onClick={() => navigate('#/cartoons')}>
          ← All cartoons
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          aria-pressed={playing}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? 'Pause' : '▶ Play'}
        </button>
      </div>

      <input
        className="title-input"
        value={scene.title}
        placeholder="Name your cartoon"
        aria-label="Cartoon title"
        onChange={(event) => patch({ title: event.target.value })}
      />

      <div className="cartoon-stage" style={{ background: background.css }}>
        <SceneStage
          actors={scene.actors}
          characters={characters}
          playing={playing}
          revision={scene.updatedAt}
          activeId={selectedId}
          onTapped={(actorId) => setSelectedId(actorId || null)}
          onPickedUp={(actorId, x, y) => {
            const actor = scene.actors.find((item) => item.id === actorId)
            if (!actor) return
            setSelectedId(actorId)
            drag.current = { id: actorId, dx: actor.x - x, dy: actor.y - y }
          }}
          onDragged={(x, y) => {
            const current = drag.current
            if (!current) return
            update(
              moveActor(scene, current.id, {
                x: clamp01(x + current.dx),
                y: clamp01(y + current.dy),
              }),
            )
          }}
          onDropped={() => {
            drag.current = null
          }}
        />

        {words && (
          <div
            className={`cartoon-bubble ${speaker ? 'on-actor' : 'narrator'}`}
            style={bubbleStyle}
            role="status"
          >
            {words}
          </div>
        )}

        {scene.actors.length === 0 && (
          <p className="cartoon-stage-empty">
            Tap a character below to put them on the stage, then drag them into place.
          </p>
        )}
      </div>

      <p className="hint">
        Tap someone on the stage to change them, or drag to move them. {sceneTitle(scene)} saves
        itself as you go.
      </p>

      <div className="cartoon-group">
        <h3>On the stage</h3>
        {characters.length === 0 ? (
          <p className="hint">
            There is nobody in the Cast yet.{' '}
            <a href="#/cast">Make a character</a> and come back.
          </p>
        ) : (
          <div className="cartoon-cast" role="group" aria-label="Add a character to the stage">
            {characters.map((character) => {
              const url = pictureUrl(character)
              const label = character.name.trim() || 'Unnamed'
              return (
                <button
                  key={character.id}
                  type="button"
                  className="cast-chip"
                  onClick={() => addCharacter(character)}
                  title={`Put ${label} on the stage`}
                >
                  {url ? <img src={url} alt="" /> : <span className="cast-initial">{label.slice(0, 1)}</span>}
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        )}
      </div>

      {selected && (
        <div className="actor-panel">
          <div className="actor-panel-head">
            <strong>{nameOf(selected)}</strong>
            <div className="actor-panel-tools">
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() =>
                  update(moveActor(scene, selected.id, { facing: selected.facing === 1 ? -1 : 1 }))
                }
                aria-label={`Turn ${nameOf(selected)} around`}
              >
                ⇄ Turn
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  update(removeActor(scene, selected.id))
                  setSelectedId(null)
                }}
              >
                Take off stage
              </button>
            </div>
          </div>

          <label className="actor-size">
            <span>Size</span>
            <input
              type="range"
              min={0.22}
              max={1.15}
              step={0.01}
              value={selected.scale}
              onChange={(event) =>
                update(moveActor(scene, selected.id, { scale: Number(event.target.value) }))
              }
            />
          </label>

          <div className="motion-row" role="group" aria-label={`${nameOf(selected)} motion`}>
            {SCENE_MOTIONS.filter((item) => !item.needsBones || selected.hasBones).map((item) => (
              <button
                key={item.name}
                type="button"
                className={`motion-btn ${selected.motion === item.name ? 'on' : ''}`}
                aria-pressed={selected.motion === item.name}
                onClick={() => update(moveActor(scene, selected.id, { motion: item.name }))}
              >
                <strong>{item.label}</strong>
              </button>
            ))}
          </div>

          {!selected.hasBones && (
            <p className="hint">
              This drawing moves as one piece. Add bones in Animate to make it walk or jump.
            </p>
          )}

          <button
            type="button"
            className={`btn btn-ghost btn-sm ${scene.speakerId === selected.id ? 'on' : ''}`}
            aria-pressed={scene.speakerId === selected.id}
            onClick={() =>
              patch({ speakerId: scene.speakerId === selected.id ? null : selected.id })
            }
          >
            {scene.speakerId === selected.id ? '✓ Says the words' : '💬 Says the words'}
          </button>
        </div>
      )}

      <div className="cartoon-group">
        <h3>The words</h3>
        <AutoTextarea
          className="bubble-input"
          value={scene.words}
          placeholder="What are they saying? Leave it empty for no bubble."
          aria-label="Speech bubble words"
          onChange={(event) => patch({ words: event.target.value })}
        />
        <div className="speaker-row" role="group" aria-label="Who says the words">
          <button
            type="button"
            className={`speaker-chip ${scene.speakerId === null ? 'on' : ''}`}
            aria-pressed={scene.speakerId === null}
            onClick={() => patch({ speakerId: null })}
          >
            Narrator
          </button>
          {scene.actors.map((actor) => (
            <button
              key={actor.id}
              type="button"
              className={`speaker-chip ${scene.speakerId === actor.id ? 'on' : ''}`}
              aria-pressed={scene.speakerId === actor.id}
              onClick={() => patch({ speakerId: actor.id })}
            >
              {nameOf(actor)}
            </button>
          ))}
        </div>
      </div>

      <div className="cartoon-group">
        <h3>Where it happens</h3>
        <div className="bg-row" role="group" aria-label="Background">
          {BACKGROUNDS.map((item) => (
            <button
              key={item.name}
              type="button"
              className={`bg-chip ${scene.background === item.name ? 'on' : ''}`}
              style={{ background: item.css }}
              aria-pressed={scene.background === item.name}
              aria-label={item.label}
              title={item.label}
              onClick={() => patch({ background: item.name })}
            >
              <span>{item.label}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="editor-bottom">
        <button className="btn btn-danger btn-sm" onClick={onDelete}>
          Delete cartoon
        </button>
      </div>
    </div>
  )
}
