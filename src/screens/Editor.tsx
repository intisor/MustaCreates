import type { Character, Project, StoryPage } from '../types'
import AutoTextarea from '../components/AutoTextarea'
import { pictureUrl } from '../lib/blobUrl'
import { timeAgo } from '../lib/format'
import { navigate } from '../lib/router'
import { pageStar, addStoryPage, moveStoryPage, removeStoryPage, togglePageCast } from '../lib/pages'
import { useDictation } from '../hooks/useDictation'
import { characterLabel } from '../lib/names'

type Props = {
  project: Project
  characters: Character[]
  savedAt: number
  busy: boolean
  busyNote: string
  onChange: (project: Project) => void
  onDelete: () => void
  onPublish: () => void
  onPictures: () => void
  /** Turns the pages into a cartoon film and opens the player. */
  onMakeMovie: () => void
  onUndo: (message: string, run: () => void) => void
}

export default function Editor({
  project,
  characters,
  savedAt,
  busy,
  busyNote,
  onChange,
  onDelete,
  onPublish,
  onPictures,
  onMakeMovie,
  onUndo,
}: Props) {
  const update = (patch: Partial<Project>) => onChange({ ...project, ...patch, updatedAt: Date.now() })
  const updatePage = (id: string, patch: Partial<StoryPage>) =>
    update({ pages: project.pages.map((page) => (page.id === id ? { ...page, ...patch } : page)) })

  const addPage = () => update({ pages: addStoryPage(project.pages) })

  /**
   * Deleting a page keeps the old list around briefly so the Undo button can put it
   * back exactly where it was, words and cast included.
   */
  const removePage = (id: string) => {
    const before = project.pages
    const index = before.findIndex((page) => page.id === id)
    update({ pages: removeStoryPage(before, id) })
    if (index === -1) return
    onUndo(`Page ${index + 1} deleted`, () => update({ pages: before }))
  }

  /** One tap copies a page just after itself: the usual way a story grows. */
  const duplicatePage = (id: string) => {
    const at = project.pages.findIndex((page) => page.id === id)
    if (at === -1) return
    const copy = { ...project.pages[at], id: crypto.randomUUID() }
    const next = [...project.pages]
    next.splice(at + 1, 0, copy)
    update({ pages: next })
  }

  const movePage = (index: number, direction: number) =>
    update({ pages: moveStoryPage(project.pages, index, direction) })

  const toggleCast = (pageId: string, characterId: string) =>
    update({
      pages: project.pages.map((page) =>
        page.id === pageId ? togglePageCast(page, characterId) : page,
      ),
    })

  const setStar = (pageId: string, characterId: string) =>
    update({
      pages: project.pages.map((page) =>
        page.id === pageId
          ? { ...page, starCharacterId: page.starCharacterId === characterId ? null : characterId }
          : page,
      ),
    })

  return (
    <div className="editor">
      {/* Sideways this stays put and the pages run across; stacked, it is the old page. */}
      <div className="editor-head">
      <div className="editor-top">
        <button className="back-link" onClick={() => navigate('#/stories')}>
          ← All stories
        </button>
        <button className="btn btn-read btn-sm" onClick={() => navigate(`#/read/${project.id}`)}>
          ▶ Read
        </button>
      </div>

      {/* A long title wraps onto a second line instead of hiding its end. */}
      <AutoTextarea
        className="title-input"
        rows={1}
        value={project.title}
        placeholder="Name your story"
        aria-label="Story title"
        onChange={(event) => update({ title: event.target.value })}
      />
      <div className="editor-sub">
        <span>
          {project.pages.length} {project.pages.length === 1 ? 'page' : 'pages'}
        </span>
        <span>·</span>
        <span>Saved {timeAgo(savedAt)}</span>
      </div>

      {characters.length > 0 && (
        <div className="cover-row">
          <span className="cover-label">Cover star</span>
          <div className="cast-row">
            {characters.map((character, characterIndex) => {
              const url = pictureUrl(character)
              const label = characterLabel(character, characterIndex)
              const active = project.coverCharacterId === character.id
              return (
                <button
                  key={character.id}
                  className={`cast-chip ${active ? 'on' : ''}`}
                  onClick={() => update({ coverCharacterId: active ? null : character.id })}
                >
                  {url ? (
                    <img src={url} alt="" />
                  ) : (
                    <span className="cast-initial">{label.slice(0, 1)}</span>
                  )}
                  <span>{label}</span>
                </button>
              )
            })}
          </div>
        </div>
      )}

      </div>

      <div className="pages-row">
      {project.pages.map((page, index) => (
        <PageCard
          key={page.id}
          page={page}
          index={index}
          total={project.pages.length}
          characters={characters}
          onText={(text) => updatePage(page.id, { text })}
          onToggleCast={(characterId) => toggleCast(page.id, characterId)}
          onStar={(characterId) => setStar(page.id, characterId)}
          onMove={movePage}
          onDuplicate={() => duplicatePage(page.id)}
          onRemove={removePage}
        />
      ))}

      <button className="add-page" onClick={addPage}>
        + Add a page
      </button>

      </div>

      <div className="editor-bottom">
        <button className="btn btn-ghost btn-sm" onClick={() => navigate('#/cast')}>
          Open the Character Bible
        </button>
        <button className="btn btn-danger btn-sm delete-story" onClick={onDelete}>
          Delete story
        </button>
      </div>

      <div className="editor-bar">
        {busy && (
          <p className="editor-progress" role="status">
            {busyNote || 'Working…'}
          </p>
        )}
        <div className="editor-bar-inner">
          <button className="btn btn-ghost" onClick={onPublish} disabled={busy}>
            {busy ? 'Working…' : 'PDF'}
          </button>
          <button
            className="btn btn-read"
            onClick={onMakeMovie}
            disabled={busy}
            aria-label="Make a movie from this story"
          >
            🎬 Movie
          </button>
          <button className="btn btn-primary" onClick={onPictures} disabled={busy}>
            {busy ? 'Working…' : 'Share pictures'}
          </button>
        </div>
      </div>
    </div>
  )
}

type PageProps = {
  page: StoryPage
  index: number
  total: number
  characters: Character[]
  onText: (text: string) => void
  onToggleCast: (characterId: string) => void
  onStar: (characterId: string) => void
  onMove: (index: number, direction: number) => void
  onDuplicate: () => void
  onRemove: (id: string) => void
}

/** One-tap openers, so the page is never a blank stare. */
const STARTERS = [
  'Once there was',
  'But then',
  'So then',
  'Suddenly',
  'The end.',
]

function PageCard({
  page,
  index,
  total,
  characters,
  onText,
  onToggleCast,
  onStar,
  onMove,
  onDuplicate,
  onRemove,
}: PageProps) {
  const dictation = useDictation((text) => onText(page.text ? `${page.text.trimEnd()} ${text}` : text))
  const star = pageStar(page)
  const starCharacter = characters.find((character) => character.id === star)
  const starUrl = pictureUrl(starCharacter ?? {})

  const addStarter = (opener: string) => {
    const text = page.text.trim()
    // Always leave a space after the opener, so she can just keep typing.
    onText(text ? `${text}\n${opener} ` : `${opener} `)
  }

  return (
    <article className="page-card">
      <div className="page-head">
        <span className="page-num">Page {index + 1}</span>
        <div className="page-tools">
          {dictation.supported && (
            <button
              className={`icon-btn ${dictation.listening ? 'recording' : ''}`}
              onClick={dictation.toggle}
              aria-label={dictation.listening ? 'Stop dictating' : 'Dictate this page'}
            >
              {dictation.listening ? '◼' : '🎤'}
            </button>
          )}
          <button
            className="icon-btn"
            onClick={() => onMove(index, -1)}
            disabled={index === 0}
            aria-label="Move page up"
          >
            ↑
          </button>
          <button
            className="icon-btn"
            onClick={() => onMove(index, 1)}
            disabled={index === total - 1}
            aria-label="Move page down"
          >
            ↓
          </button>
          <button className="icon-btn" onClick={onDuplicate} aria-label="Copy this page">
            ⧉
          </button>
          <button className="icon-btn" onClick={() => onRemove(page.id)} aria-label="Delete page">
            ✕
          </button>
        </div>
      </div>

      {starCharacter && (
        <div className="page-picture">
          {starUrl ? (
            <img src={starUrl} alt={`${starCharacter.name} on this page`} />
          ) : (
            <span className="page-picture-empty">{starCharacter.name.slice(0, 1)}</span>
          )}
        </div>
      )}

      <AutoTextarea
        value={page.text}
        placeholder="Once upon a time…"
        aria-label={`Page ${index + 1} story text`}
        onChange={(event) => onText(event.target.value)}
      />

      <div className="starter-row" role="group" aria-label="Story starters">
        {STARTERS.map((opener) => (
          <button
            key={opener}
            type="button"
            className="starter-chip"
            onClick={() => addStarter(opener)}
          >
            {opener}
          </button>
        ))}
      </div>

      {characters.length > 0 && (
        <div className="cast-row">
          {characters.map((character, characterIndex) => {
            const url = pictureUrl(character)
            const label = characterLabel(character, characterIndex)
            const active = page.cast.includes(character.id)
            return (
              <button
                key={character.id}
                className={`cast-chip ${active ? 'on' : ''}`}
                aria-pressed={active}
                onClick={() => onToggleCast(character.id)}
              >
                {url ? (
                  <img src={url} alt="" />
                ) : (
                  <span className="cast-initial">{label.slice(0, 1)}</span>
                )}
                <span>{label}</span>
              </button>
            )
          })}
        </div>
      )}

      {page.cast.length > 0 && (
        <div className="star-row">
          <span className="star-label">Draw big</span>
          {page.cast.map((id) => {
            const character = characters.find((item) => item.id === id)
            if (!character) return null
            const active = star === id
            return (
              <button
                key={id}
                type="button"
                className={`star-chip ${active ? 'on' : ''}`}
                aria-pressed={active}
                onClick={() => onStar(id)}
                title={`Draw ${characterLabel(character)} big on this page`}
              >
                {characterLabel(character)}
              </button>
            )
          })}
        </div>
      )}
    </article>
  )
}
