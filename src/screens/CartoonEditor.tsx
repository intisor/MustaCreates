import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { Backdrop, Character, Prop } from '../types'
import type { SavedScene } from '../lib/cartoon'
import { keepScene, useScene } from '../lib/world'
import {
  MAX_HOLD_MS,
  MIN_HOLD_MS,
  addActor,
  addLine,
  addShot,
  cartoonTitle,
  clampDropSpot,
  crowdScale,
  duplicateShot,
  ensureShots,
  indexOfShot,
  moveActor,
  setActorMotion,
  moveActorToShot,
  moveShot,
  removeActor,
  removeLine,
  removeShot,
  STARTERS,
  starterShots,
  suggestedCartoonTitle,
  setAllMotions,
  shotName,
  speakingLines,
  updateLine,
  updateShot,
  type Cartoon,
} from '../lib/cartoon'
import { BACKGROUNDS, backgroundByName } from '../lib/scene'
import { MOTIONS, motionByName, moveHint, moveLength, type Move } from '../lib/motions'
import { blobUrl, pictureUrl } from '../lib/blobUrl'
import { navigate } from '../lib/router'
import { characterLabel } from '../lib/names'
import CartoonStage from '../components/CartoonStage'
import ShotStrip from '../components/ShotStrip'
import AutoTextarea from '../components/AutoTextarea'

type Props = {
  cartoon: Cartoon
  characters: Character[]
  props: Prop[]
  backdrops: Backdrop[]
  moves: Move[]
  savedScenes: SavedScene[]
  onChange: (cartoon: Cartoon) => void
  onDelete: () => void
  onPlay: () => void
  /** Keeps the current stage as a scene she can use again. */
  onKeepScene: (scene: SavedScene) => void
  /** Pushes a step onto the undo history. */
  onCheckpoint: () => void
  canUndo: boolean
  onUndo: () => void
}

type Drop = { characterId: string; x: number; y: number }

const DRAG_TYPE = 'application/x-mustacreates-character'

/**
 * What each ring button does, said the way a six-year-old would need it.
 *
 * "Talk", "Size", "Turn" and "Bye" are clear to whoever built them and vague to
 * everyone else — "Bye" especially reads like it deletes her for good. Each button
 * now explains itself in one short line while the ring is open and nothing is
 * selected. No new step, no tutorial.
 */
const RING_HELP: Record<'talk' | 'size' | 'turn' | 'bye', string> = {
  talk: 'Talk — give her something to say.',
  size: 'Size — make her bigger or smaller.',
  turn: 'Turn — she faces the other way.',
  bye: 'Bye — take her off this shot. Nothing is erased.',
}

/**
 * The studio, built around a crowded stage.
 *
 * The stage is the editor: drag somebody in from the cast tray, drag her around,
 * tap her for the little ring, and type what somebody says. Everything else —
 * shots, backgrounds, timing — is one row of big buttons underneath.
 */
export default function CartoonEditor({
  cartoon,
  characters,
  props,
  backdrops,
  moves,
  savedScenes,
  onChange,
  onKeepScene,
  onDelete,
  onPlay,
  onCheckpoint,
  canUndo,
  onUndo,
}: Props) {
  const [shotId, setShotId] = useState(() => cartoon.shots[0]?.id ?? '')
  // A starter cartoon arrives with someone on stage, so open on her ring rather
  // than a stage that looks decorative until she works out she has to tap it.
  const [selectedId, setSelectedId] = useState<string | null>(
    () => cartoon.shots[0]?.actors[0]?.id ?? null,
  )
  const [editingLine, setEditingLine] = useState<string | null>(
    () => cartoon.shots[0]?.lines[0]?.id ?? null,
  )
  const [ring, setRing] = useState<'size' | null>(null)
  const [helping, setHelping] = useState<'talk' | 'size' | 'turn' | 'bye' | null>(null)
  const [picking, setPicking] = useState(false)
  const [playing, setPlaying] = useState(true)
  const [confirming, setConfirming] = useState(false)
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [keepNote, setKeepNote] = useState<string | null>(null)
  const [incoming, setIncoming] = useState<Drop | null>(null)
  const [carrying, setCarrying] = useState<string | null>(null)
  const byId = useMemo(() => new Map(characters.map((item) => [item.id, item])), [characters])
  // Props are drawn like characters but named and handled differently.
  const propById = useMemo(() => new Map(props.map((item) => [item.id, item])), [props])

  const shot = cartoon.shots.find((item) => item.id === shotId) ?? cartoon.shots[0]
  const shotIndex = Math.max(0, indexOfShot(cartoon, shot?.id ?? ''))
  const selected = shot?.actors.find((actor) => actor.id === selectedId) ?? null
  const background = backgroundByName(shot?.background ?? 'paper')

  useEffect(() => {
    if (!cartoon.shots.some((item) => item.id === shotId)) {
      setShotId(cartoon.shots[0]?.id ?? '')
      setSelectedId(null)
    }
  }, [cartoon.shots, shotId])

  useEffect(() => {
    if (!selected) {
      setRing(null)
      setHelping(null)
    }
  }, [selected])

  const change = (next: Cartoon) => {
    onCheckpoint()
    onChange(ensureShots(next))
  }

  const nameOf = (actorId: string) => {
    const actor = shot?.actors.find((item) => item.id === actorId)
    if (actor?.kind === 'prop') return propById.get(actor.characterId)?.name ?? 'A thing'
    const character = actor ? byId.get(actor.characterId) : undefined
    const index = actor && shot ? shot.actors.indexOf(actor) : 0
    // A crowd can hold the same character twice; number them so the pickers stay clear.
    const base = character ? characterLabel(character, index) : 'Someone'
    if (!shot) return base
    const same = shot.actors.filter((item) => item.characterId === actor?.characterId)
    return same.length > 1 ? `${base} ${same.findIndex((item) => item.id === actorId) + 1}` : base
  }

  /** Her title if she typed one, otherwise a name from the cast and the place. */
  const suggested = suggestedCartoonTitle(
    cartoon,
    shot ? shot.actors.map((actor) => nameOf(actor.id)) : [],
  )

  /** Adds her where the finger is, and opens the words box: the flow she expects. */
  const dropActor = useCallback(
    (characterId: string, x?: number, y?: number, kind: 'character' | 'prop' = 'character') => {
      if (!shot) return
      // No position means the next free spot, so a second tap never lands on the first.
      const at = x === undefined || y === undefined ? undefined : { x, y }
      const next = addActor(cartoon, shot.id, characterId, crypto.randomUUID(), at, kind)
      const added = next.shots
        .find((item) => item.id === shot.id)
        ?.actors.slice(-1)[0]
      change(next)
      setIncoming(null)
      setCarrying(null)
      setPicking(false)
      if (!added) return
      setSelectedId(added.id)
      // She is selected, with the ring ready. The bubble is one tap away — adding a
      // blank bubble for every arrival would leave a list of empty boxes behind.
      setEditingLine(null)
    },
    // `change` is recreated per render but only calls stable props.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cartoon, shot],
  )

  const drag = useRef<{ id: string } | null>(null)

  const ringStyle: CSSProperties | null = selected
    ? {
        left: `${Math.min(86, Math.max(14, selected.x * 100))}%`,
        top: `${Math.min(74, Math.max(22, selected.y * 100 - selected.scale * 42))}%`,
      }
    : null

  if (!shot) return null


  if (confirming) {
    return (
      <div className="cartoon-editor">
        <div className="confirm-card">
          <h2>Throw away “{cartoonTitle(cartoon)}”?</h2>
          <p>Every shot and every line goes with it. You can still undo for a moment afterwards.</p>
          <div className="confirm-actions">
            <button className="btn btn-ghost" onClick={() => setConfirming(false)}>
              Keep it
            </button>
            <button className="btn btn-danger" onClick={onDelete}>
              Throw it away
            </button>
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="cartoon-editor">
      <div className="editor-top">
        <button className="back-link" onClick={() => navigate('#/cartoons')}>
          ← All cartoons
        </button>
        <div className="editor-top-tools">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo the last change"
          >
            ↶ Undo
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            aria-pressed={playing}
            onClick={() => setPlaying(!playing)}
          >
            {playing ? 'Pause' : '▶ Move'}
          </button>
          <button type="button" className="btn btn-primary btn-sm" onClick={onPlay}>
            ▶ Play
          </button>
        </div>
      </div>

      <input
        className="title-input"
        value={cartoon.title}
        placeholder={suggested}
        aria-label="Cartoon title"
        onChange={(event) => change({ ...cartoon, title: event.target.value })}
      />
      {!cartoon.title.trim() && (
        // A placeholder alone would look like a name she chose. Say plainly that
        // the title is a suggestion and that it can be typed over.
        <p className="title-hint">
          Called “{suggested}” for now — tap the name to change it.
        </p>
      )}

      <div
        className="cartoon-stage"
        style={{ background: background.css }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes(DRAG_TYPE)) return
          event.preventDefault()
          const rect = event.currentTarget.getBoundingClientRect()
          const spot = clampDropSpot(
            (event.clientX - rect.left) / rect.width,
            (event.clientY - rect.top) / rect.height,
            crowdScale(shot.actors.length),
          )
          setIncoming({ characterId: carrying ?? '', x: spot.x, y: spot.y })
        }}
        onDragLeave={() => setIncoming(null)}
        onDrop={(event) => {
          const id = event.dataTransfer.getData(DRAG_TYPE) || carrying
          if (!id) return
          event.preventDefault()
          const rect = event.currentTarget.getBoundingClientRect()
          const spot = clampDropSpot(
            (event.clientX - rect.left) / rect.width,
            (event.clientY - rect.top) / rect.height,
            crowdScale(shot.actors.length),
          )
          dropActor(id, spot.x, spot.y, propById.has(id) ? 'prop' : 'character')
        }}
      >
        <CartoonStage
          shot={shot}
          characters={characters}
          props={props}
          backdrops={backdrops}
          moves={moves}
          playing={playing}
          revision={cartoon.updatedAt}
          selectedId={selectedId}
          incoming={incoming}
          onSelect={(id) => {
            setSelectedId(id)
            if (!id) {
              setRing(null)
              setEditingLine(null)
            } else {
              const line = speakingLines(shot).find((item) => item.speakerId === id)
              setEditingLine(line?.id ?? null)
            }
          }}
          onMove={(actorId, x, y) => {
            drag.current = { id: actorId }
            onChange(moveActor(cartoon, shot.id, actorId, { x, y }))
          }}
          onResize={(actorId, scale) => {
            drag.current = { id: actorId }
            onChange(moveActor(cartoon, shot.id, actorId, { scale }))
          }}
          onCommit={() => {
            if (drag.current) onCheckpoint()
            drag.current = null
          }}
        />

        {selected && ringStyle && (
          <div
            className="actor-ring"
            style={ringStyle}
            role="group"
            aria-label={`${nameOf(selected.id)} tools`}
          >
            {selected.kind !== 'prop' && (
            <button
              type="button"
              className="ring-btn say"
              onPointerDown={() => setHelping('talk')}
              onClick={() => {
                const line = speakingLines(shot).find((item) => item.speakerId === selected.id)
                if (line) {
                  setEditingLine(line.id)
                } else {
                  const next = addLine(cartoon, shot.id, selected.id)
                  const added = next.shots.find((item) => item.id === shot.id)?.lines.slice(-1)[0]
                  change(next)
                  if (added) setEditingLine(added.id)
                }
              }}
            >
              💬<span>Talk</span>
            </button>
            )}
            <button
              type="button"
              className="ring-btn size"
              aria-pressed={ring === 'size'}
              onPointerDown={() => setHelping('size')}
              onClick={() => setRing(ring === 'size' ? null : 'size')}
            >
              ⤢<span>Size</span>
            </button>
            {selected.kind !== 'prop' && (
            <button
              type="button"
              className="ring-btn turn"
              aria-label={`Turn ${nameOf(selected.id)} around`}
              onPointerDown={() => setHelping('turn')}
              onClick={() =>
                change(
                  moveActor(cartoon, shot.id, selected.id, {
                    facing: selected.facing === 1 ? -1 : 1,
                  }),
                )
              }
            >
              ⇄<span>Turn</span>
            </button>
            )}
            <button
              type="button"
              className="ring-btn bye"
              aria-label={`Take ${nameOf(selected.id)} off the stage`}
              onPointerDown={() => setHelping('bye')}
              onClick={() => {
                change(removeActor(cartoon, shot.id, selected.id))
                setSelectedId(null)
                setRing(null)
                setEditingLine(null)
              }}
            >
              ✕<span>Bye</span>
            </button>
            {helping && (
              <p className="ring-hint" role="status" aria-live="polite">
                {RING_HELP[helping]}
              </p>
            )}
          </div>
        )}

        {selected && ring === 'size' && (
          <div className="size-pop" onClick={(event) => event.stopPropagation()}>
            <button
              type="button"
              aria-label="Smaller"
              onClick={() =>
                change(moveActor(cartoon, shot.id, selected.id, { scale: selected.scale - 0.08 }))
              }
            >
              −
            </button>
            <span>{Math.round(selected.scale * 100)}%</span>
            <button
              type="button"
              aria-label="Bigger"
              onClick={() =>
                change(moveActor(cartoon, shot.id, selected.id, { scale: selected.scale + 0.08 }))
              }
            >
              +
            </button>
          </div>
        )}

        <span className="crowd-count" aria-hidden="true">
          {shot.actors.length === 0 ? 'empty stage' : `${shot.actors.length} on stage`}
        </span>
      </div>

      <ShotStrip
        cartoon={cartoon}
        characters={characters}
        props={props}
        backdrops={backdrops}
        activeId={shot.id}
        menuFor={menuFor}
        onMenu={setMenuFor}
        onPick={(id) => {
          setShotId(id)
          setSelectedId(null)
          setEditingLine(null)
          setRing(null)
          setPicking(false)
        }}
        onCopy={() => {
          const { cartoon: next, index } = duplicateShot(cartoon, shot.id)
          change(next)
          setShotId(next.shots[index].id)
          setSelectedId(null)
        }}
        onAdd={() => {
          const { cartoon: next, index } = addShot(cartoon, shotIndex, shot.background)
          change(next)
          setShotId(next.shots[index].id)
          setSelectedId(null)
        }}
        onMove={(id, direction) => change(moveShot(cartoon, id, direction))}
        onRemove={(id) => {
          const next = removeShot(cartoon, id)
          change(next)
          if (id === shot.id) setShotId(next.shots[0]?.id ?? '')
        }}
        onActorDrop={(actorId, fromShotId, toShotId) =>
          change(moveActorToShot(cartoon, fromShotId, actorId, toShotId))
        }
      />

      {shot.actors.length === 0 && (
        <div className="scene-block">
          <p className="hint center">
            Drag a character onto the stage, or start with a scene and change it.
          </p>
          {savedScenes.length > 0 && (
            <div className="scene-row" role="group" aria-label="Her own scenes">
              {savedScenes.map((scene) => (
                <button
                  key={scene.id}
                  type="button"
                  className="scene-chip own"
                  onClick={() => {
                    const next = useScene(cartoon, shot.id, scene)
                    change(next)
                    const cast = next.shots.find((item) => item.id === shot.id)?.actors ?? []
                    setSelectedId(cast[0]?.id ?? null)
                  }}
                >
                  <strong>{scene.name}</strong>
                  <span>{scene.actors.length === 1 ? '1 person' : `${scene.actors.length} people`}</span>
                </button>
              ))}
            </div>
          )}
          {characters.length > 0 && (
            <div className="scene-row" role="group" aria-label="Start with a scene">
              {STARTERS.map((starter) => (
                <button
                  key={starter.name}
                  type="button"
                  className="scene-chip"
                  onClick={() => {
                    // One tap from an empty stage to a scene with her own cast in it.
                    // Keep whoever she had picked if the new scene still has her, so
                    // the ring does not vanish the moment it was being used.
                    const cast = characters.map((character) => character.id)
                    // Reuse the shot that is already open. A fresh id would read as
                    // "the current shot was deleted", which resets the stage below her.
                    const shots = starterShots(starter.name, cast, shot.id)
                    const kept = shots
                      .find((item) => item.id === shot.id)
                      ?.actors.find((actor) => actor.id === selectedId)
                    const lead = kept ?? shots[0].actors[0]
                    change({ ...cartoon, shots })
                    setSelectedId(lead?.id ?? null)
                    setEditingLine(
                      shots[0].lines.find((line) => line.speakerId === lead?.id)?.id ?? null,
                    )
                  }}
                >
                  <strong>{starter.label}</strong>
                  <span>{starter.blurb}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="cast-tray" role="group" aria-label="Characters you can put on stage">
        {characters.map((character) => {
          const url = pictureUrl(character)
          const label = characterLabel(character, characters.indexOf(character))
          return (
            <button
              key={character.id}
              type="button"
              className="tray-chip"
              draggable
              onDragStart={(event) => {
                event.dataTransfer.setData(DRAG_TYPE, character.id)
                event.dataTransfer.effectAllowed = 'copy'
                setCarrying(character.id)
              }}
              onDragEnd={() => {
                setCarrying(null)
                setIncoming(null)
              }}
              onClick={() => dropActor(character.id)}
              title={`Drag ${label} onto the stage`}
            >
              {url ? <img src={url} alt="" /> : <span className="cast-initial">{label.slice(0, 1)}</span>}
              <span>{label}</span>
            </button>
          )
        })}
        <a className="tray-chip tray-add" href="#/things">
          <span className="cast-initial">＋</span>
          <span>New</span>
        </a>
      </div>

      {props.length > 0 && (
        <div className="cast-tray things-tray" role="group" aria-label="Things she can put on stage">
          {props.map((prop) => {
            const url = pictureUrl(prop)
            return (
              <button
                key={prop.id}
                type="button"
                className="tray-chip thing-chip"
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData(DRAG_TYPE, prop.id)
                  event.dataTransfer.effectAllowed = 'copy'
                  setCarrying(prop.id)
                }}
                onDragEnd={() => {
                  setCarrying(null)
                  setIncoming(null)
                }}
                onClick={() => dropActor(prop.id, 0.5, 0.94, 'prop')}
                title={`Drag ${prop.name} onto the stage`}
              >
                {url ? <img src={url} alt="" /> : <span className="cast-initial">{prop.name.slice(0, 1)}</span>}
                <span>{prop.name}</span>
              </button>
            )
          })}
          <a className="tray-chip tray-add" href="#/things">
            <span className="cast-initial">＋</span>
            <span>Thing</span>
          </a>
        </div>
      )}

      <div className="stage-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setPicking(!picking)}>
          ＋ Add someone
        </button>
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            const { cartoon: next, index } = addShot(cartoon, shotIndex, shot.background)
            change(next)
            setShotId(next.shots[index].id)
            setSelectedId(null)
            setEditingLine(null)
          }}
        >
          ＋ New shot
        </button>
        {shot.actors.length > 1 && (
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => change(setAllMotions(cartoon, shot.id, 'dance'))}
          >
            ♪ Everyone dance
          </button>
        )}
      </div>

      {picking && (
        <div className="cartoon-group cast-picker">
          <div className="group-head">
            <h3><span className="step-pip">＋</span> Who comes on?</h3>
            <button type="button" className="link-btn" onClick={() => setPicking(false)}>
              Close
            </button>
          </div>
          {characters.length === 0 ? (
            <p className="hint">
              There is nobody in the Cast yet. <a href="#/things">Make a character</a> and come back.
            </p>
          ) : (
            <div className="cartoon-cast" role="group" aria-label="Add a character to the stage">
              {characters.map((character) => {
                const url = pictureUrl(character)
                const label = characterLabel(character, characters.indexOf(character))
                return (
                  <button
                    key={character.id}
                    type="button"
                    className="cast-chip"
                    onClick={() => dropActor(character.id)}
                  >
                    {url ? <img src={url} alt="" /> : <span className="cast-initial">{label.slice(0, 1)}</span>}
                    <span>{label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {selected && (
        <div className="cartoon-group">
          <div className="group-head">
            <h3><span className="step-pip">↻</span> What {nameOf(selected.id)} does</h3>
            <span className="hint">{motionByName(selected.motion).hint}</span>
          </div>
          <div className="motion-row" role="group" aria-label={`${nameOf(selected.id)} motion`}>
            {MOTIONS.map((item) => (
              <button
                key={item.name}
                type="button"
                className={`motion-btn ${!selected.moveId && selected.motion === item.name ? 'on' : ''}`}
                aria-pressed={!selected.moveId && selected.motion === item.name}
                title={item.hint}
                onClick={() =>
                  change(
                    setActorMotion(cartoon, shot.id, selected.id, { motion: item.name, moveId: undefined }),
                  )
                }
              >
                <strong>{item.label}</strong>
              </button>
            ))}
          </div>
          {moves.length > 0 && (
            <>
              <p className="hint">Or something she made up:</p>
              <div className="motion-row moved-row" role="group" aria-label="Her own moves">
                {moves.map((move) => (
                  <button
                    key={move.id}
                    type="button"
                    className={`motion-btn move-btn ${selected.moveId === move.id ? 'on' : ''}`}
                    aria-pressed={selected.moveId === move.id}
                    title={moveHint(move)}
                    onClick={() =>
                      change(setActorMotion(cartoon, shot.id, selected.id, { moveId: move.id }))
                    }
                  >
                    <strong>{move.name || 'My move'}</strong>
                    <span>{(moveLength(move) / 1000).toFixed(1)}s</span>
                  </button>
                ))}
                <a className="motion-btn move-btn add-move" href="#/things">
                  ＋ Move
                </a>
              </div>
            </>
          )}
          {moves.length === 0 && (
            <p className="hint">
              She can invent a move too — <a href="#/things">make one in her world</a>.
            </p>
          )}
        </div>
      )}

      <div className="cartoon-group">
        <div className="group-head">
          <h3><span className="step-pip">💬</span> What they say</h3>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => {
              const next = addLine(cartoon, shot.id, selectedId ?? null)
              const added = next.shots.find((item) => item.id === shot.id)?.lines.slice(-1)[0]
              change(next)
              if (added) setEditingLine(added.id)
            }}
          >
            ＋ Bubble
          </button>
        </div>

        {shot.lines.length === 0 && (
          <p className="hint">No bubbles yet. Tap “Talk” on a character, or add a narrator bubble.</p>
        )}

        <div className="line-list">
          {shot.lines.map((line) => {
            const open = editingLine === line.id
            const speaker = line.speakerId ? nameOf(line.speakerId) : 'Narrator'
            return (
              <div key={line.id} className={`line-card ${open ? 'open' : ''}`}>
                <button
                  type="button"
                  className="line-head"
                  aria-expanded={open}
                  onClick={() => setEditingLine(open ? null : line.id)}
                >
                  <span className={`line-who ${line.speakerId ? '' : 'narr'}`}>
                    {line.speakerId ? '💬' : '📖'} {speaker}
                  </span>
                  <span className="line-preview">{line.text.trim() || 'Say something…'}</span>
                </button>
                {open && (
                  <div className="line-body">
                    <AutoTextarea
                      className="bubble-input"
                      value={line.text}
                      autoFocus
                      placeholder={line.speakerId ? 'What do they say?' : 'What happens?'}
                      aria-label={`Words for ${speaker}`}
                      onChange={(event) =>
                        change(updateLine(cartoon, shot.id, line.id, { text: event.target.value }))
                      }
                    />
                    <div className="speaker-row" role="group" aria-label="Who says it">
                      <button
                        type="button"
                        className={`speaker-chip ${line.speakerId === null ? 'on' : ''}`}
                        aria-pressed={line.speakerId === null}
                        onClick={() => change(updateLine(cartoon, shot.id, line.id, { speakerId: null }))}
                      >
                        📖 Narrator
                      </button>
                      {shot.actors.map((actor) => (
                        <button
                          key={actor.id}
                          type="button"
                          className={`speaker-chip ${line.speakerId === actor.id ? 'on' : ''}`}
                          aria-pressed={line.speakerId === actor.id}
                          onClick={() =>
                            change(updateLine(cartoon, shot.id, line.id, { speakerId: actor.id }))
                          }
                        >
                          {nameOf(actor.id)}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      className="link-btn danger"
                      onClick={() => {
                        change(removeLine(cartoon, shot.id, line.id))
                        setEditingLine(null)
                      }}
                    >
                      Remove this bubble
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>

      <div className="cartoon-group">
        <h3><span className="step-pip">▭</span> Where it happens</h3>
        <div className="bg-row" role="group" aria-label="Background">
          {BACKGROUNDS.map((item) => (
            <button
              key={item.name}
              type="button"
              className={`bg-chip ${shot.background === item.name ? 'on' : ''}`}
              style={{ background: item.css }}
              aria-pressed={shot.background === item.name}
              aria-label={item.label}
              title={item.label}
              onClick={() => change(updateShot(cartoon, shot.id, { background: item.name }))}
            >
              <span>{item.label}</span>
            </button>
          ))}
          {backdrops.map((backdrop) => {
            const url = blobUrl(backdrop.image)
            return (
              <button
                key={backdrop.id}
                type="button"
                className={`bg-chip drawn ${shot.backdropId === backdrop.id ? 'on' : ''}`}
                aria-pressed={shot.backdropId === backdrop.id}
                aria-label={backdrop.name}
                title={backdrop.name}
                onClick={() =>
                  change(
                    updateShot(cartoon, shot.id, {
                      backdropId: shot.backdropId === backdrop.id ? undefined : backdrop.id,
                    }),
                  )
                }
              >
                {url ? <img src={url} alt="" /> : <span>{backdrop.name}</span>}
              </button>
            )
          })}
          <a className="bg-chip add-place" href="#/things" title="Draw a place" aria-label="Draw a place">
            ＋
          </a>
        </div>
      </div>


      <div className="keep-scene-row">
        <button
          type="button"
          className="btn btn-ghost btn-sm"
          onClick={() => {
            const result = keepScene(cartoon, shot.id, shot.name ?? '')
            if (!result.scene) {
              // Said right here, not in a blocking pop-up: a phone dialog cannot be
              // dismissed by a small child without losing the scene behind it.
              setKeepNote(result.reason ?? 'Nothing to keep yet.')
              return
            }
            setKeepNote(null)
            void onKeepScene(result.scene)
          }}
        >
          ★ Keep this scene
        </button>
        <span className="hint">
          {keepNote ?? 'Keep this place, cast and their moves — then use it in any cartoon.'}
        </span>
      </div>

      <label className="scene-name-row">
        <span>This scene is called</span>
        <input
          value={shot.name ?? ''}
          placeholder={shotName(shot.name)}
          aria-label="Scene name"
          maxLength={28}
          onChange={(event) =>
            change(updateShot(cartoon, shot.id, { name: event.target.value }))
          }
        />
      </label>

      <label className="hold-row">
        <span>This scene lasts</span>
        <input
          type="range"
          min={MIN_HOLD_MS}
          max={MAX_HOLD_MS}
          step={200}
          value={shot.holdMs}
          aria-label="How long this scene lasts"
          onChange={(event) =>
            change(updateShot(cartoon, shot.id, { holdMs: Number(event.target.value) }))
          }
        />
        <strong>{(shot.holdMs / 1000).toFixed(1)}s</strong>
      </label>

      <div className="editor-bottom">
        <button className="btn btn-danger btn-sm" onClick={() => setConfirming(true)}>
          Throw this cartoon away
        </button>
      </div>
    </div>
  )
}
