import { useCallback, useEffect, useRef, useState } from 'react'
import type { Backdrop, Character, Project, Prop } from './types'
import type { Move } from './lib/motions'
import type { SavedScene } from './lib/cartoon'
import type { Rig } from './lib/rig'
import { clearBackdrop, newCartoon, pruneActor, pruneCartoon, starterCartoon, type Cartoon } from './lib/cartoon'
import {
  deleteBackdrop,
  deleteCartoon,
  deleteCharacter,
  deleteProject,
  deleteMove,
  deleteProp,
  deleteSavedScene,
  loadBackdrops,
  loadCartoons,
  loadCharacters,
  loadProjects,
  loadMoves,
  loadProps,
  loadSavedScenes,
  saveBackdrop,
  saveCartoon,
  saveCharacter,
  saveMove,
  saveProject,
  saveProp,
  saveSavedScene,
} from './db'
import { navigate, useRoute } from './lib/router'
import { downloadBlob, shareOrBundle, shareOrDownload } from './lib/files'
import { readBackup } from './lib/backup'
import { makeZip } from './lib/zip'
import { newStoryPage, removeCharacterFromProjects } from './lib/pages'
import { pickName } from './lib/names'
import { slugify } from './lib/slug'
import { storyTitle } from './lib/title'
import Shelf from './screens/Shelf'
import Cartoons from './screens/Cartoons'
import CartoonEditor from './screens/CartoonEditor'
import Watch from './screens/Watch'
import Reader from './screens/Reader'
import Editor from './screens/Editor'
import Animator from './screens/Animator'
import CharacterSheet from './components/CharacterSheet'
import SettingsSheet from './components/SettingsSheet'
import World from './screens/World'
import Studio from './screens/Studio'
import PropSheet from './components/PropSheet'
import BackdropSheet from './components/BackdropSheet'
import MoveSheet from './components/MoveSheet'
import { adoptMove, detachMove } from './lib/world'

const AUTHOR_KEY = 'mustacreates:author'
const DEFAULT_AUTHOR = 'Mustaeenah'

/**
 * Adds imported records to what is already on the shelf.
 *
 * Restoring used to replace the in-memory lists, so her own stories and cartoons
 * vanished from the screen until the next reload even though they were still on the
 * phone. Merging by id keeps both, and a restored copy of the same id still wins.
 */
function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const byId = new Map(current.map((item) => [item.id, item]))
  for (const item of incoming) byId.set(item.id, item)
  return [...byId.values()]
}

function readAuthor(): string {
  try {
    return localStorage.getItem(AUTHOR_KEY) || DEFAULT_AUTHOR
  } catch {
    return DEFAULT_AUTHOR
  }
}

type Sheet =
  | null
  | { kind: 'settings' }
  | { kind: 'character'; id: string | null }
  | { kind: 'prop'; id: string | null }
  | { kind: 'backdrop'; id: string | null }
  | { kind: 'move'; id: string | null }

export default function App() {
  const route = useRoute()
  const [projects, setProjects] = useState<Project[]>([])
  const [characters, setCharacters] = useState<Character[]>([])
  const [cartoons, setCartoons] = useState<Cartoon[]>([])
  const [props, setProps] = useState<Prop[]>([])
  const [backdrops, setBackdrops] = useState<Backdrop[]>([])
  const [moves, setMoves] = useState<Move[]>([])
  const [savedScenes, setSavedScenes] = useState<SavedScene[]>([])
  const [ready, setReady] = useState(false)
  const [author, setAuthor] = useState(readAuthor)
  const [sheet, setSheet] = useState<Sheet>(null)
  const [busy, setBusy] = useState(false)
  const [busyNote, setBusyNote] = useState('')
  const [toast, setToast] = useState('')
  const [undoAction, setUndoAction] = useState<{ label: string; run: () => void } | null>(null)
  const [saveError, setSaveError] = useState('')
  const [offline, setOffline] = useState(() => !navigator.onLine)
  const [savedAt, setSavedAt] = useState(0)

  const projectsRef = useRef<Project[]>([])
  projectsRef.current = projects
  const charactersRef = useRef<Character[]>([])
  charactersRef.current = characters
  const cartoonsRef = useRef<Cartoon[]>([])
  cartoonsRef.current = cartoons
  /** Undo history for cartoons: full snapshots, bounded, coalesced by drags. */
  const history = useRef(new Map<string, { past: Cartoon[]; last: number }>())
  const saveTimers = useRef(new Map<string, number>())
  const toastTimer = useRef(0)

  useEffect(() => {
    let alive = true
    void (async () => {
      const [
        storedProjects,
        storedCharacters,
        storedCartoons,
        storedProps,
        storedBackdrops,
        storedMoves,
        storedScenes,
      ] = await Promise.all([
        loadProjects(),
        loadCharacters(),
        loadCartoons(),
        loadProps(),
        loadBackdrops(),
        loadMoves(),
        loadSavedScenes(),
      ])
      if (!alive) return
      setProjects(storedProjects)
      setCharacters(storedCharacters)
      setCartoons(storedCartoons)
      setProps(storedProps)
      setBackdrops(storedBackdrops)
      setMoves(storedMoves)
      setSavedScenes(storedScenes)
      setReady(true)
      if (navigator.storage?.persist) void navigator.storage.persist().catch(() => undefined)
    })()
    return () => {
      alive = false
    }
  }, [])

  // Offline is normal here (the app runs on a phone with no signal). The banner is
  // reassurance, not an error: everything still saves locally.
  useEffect(() => {
    const online = () => setOffline(false)
    const down = () => setOffline(true)
    window.addEventListener('online', online)
    window.addEventListener('offline', down)
    return () => {
      window.removeEventListener('online', online)
      window.removeEventListener('offline', down)
    }
  }, [])

  const flush = useCallback(() => {
    for (const project of projectsRef.current) void saveProject(project)
    for (const cartoon of cartoonsRef.current) void saveCartoon(cartoon)
  }, [])

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [flush])

  /** Pending hard deletes, so Undo can cancel them instead of racing them. */
  const deleteTimers = useRef(new Map<string, number>())

  const notify = useCallback((message: string) => {
    setToast(message)
    setUndoAction(null)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2800)
  }, [])

  /** A toast she can take back. The real delete is deferred, so nothing is lost. */
  const undoToast = useCallback((message: string, undo: () => void, ms = 6000) => {
    setToast(message)
    setUndoAction({ label: 'Undo', run: undo })
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => {
      setToast('')
      setUndoAction(null)
    }, ms)
  }, [])

  const updateProject = useCallback(
    (project: Project) => {
      setProjects((previous) => previous.map((item) => (item.id === project.id ? project : item)))
      setSavedAt(Date.now())
      const timers = saveTimers.current
      const pending = timers.get(project.id)
      if (pending) window.clearTimeout(pending)
      timers.set(
        project.id,
        window.setTimeout(() => {
          timers.delete(project.id)
          // A full disk must not look like a successful save: she would keep typing
          // into a story that never reaches storage.
          void saveProject(project).catch(() => {
            setSaveError('Your story is too big to save. Try removing a drawing.')
          })
        }, 350),
      )
    },
    [],
  )

  const createProject = useCallback(async () => {
    const now = Date.now()
    const project: Project = {
      id: crypto.randomUUID(),
      title: '',
      pages: [newStoryPage()],
      coverCharacterId: characters[0]?.id ?? null,
      createdAt: now,
      updatedAt: now,
    }
    await saveProject(project)
    setProjects((previous) => [project, ...previous])
    navigate(`#/story/${project.id}`)
  }, [characters])

  /**
   * A new cartoon opens with something already happening.
   *
   * An empty stage was where a first cartoon stalled: she had a cast and no idea
   * what to do with it. With a cast, the dance starter fills the first shot; with
   * nobody, it stays blank and the editor invites her to draw someone.
   */
  const createCartoon = useCallback(async () => {
    const cast = characters.map((character) => character.id)
    const cartoon = cast.length > 0 ? starterCartoon('dance', cast) : newCartoon()
    await saveCartoon(cartoon)
    setCartoons((previous) => [cartoon, ...previous])
    navigate(`#/cartoon/${cartoon.id}`)
  }, [characters])

  /**
   * Deleting a story is deferred, like deleting a character: the words and drawings
   * stay in storage until the toast expires, so "Undo" is real and not cosmetic.
   */
  const removeProject = useCallback(
    (id: string) => {
      const removed = projectsRef.current.find((project) => project.id === id)
      if (!removed) return
      setProjects((previous) => previous.filter((project) => project.id !== id))
      // Back to the story list, not to the cartoon studio at "/".
      navigate('#/shelf')

      deleteTimers.current.set(
        id,
        window.setTimeout(() => {
          deleteTimers.current.delete(id)
          void deleteProject(id)
        }, 6000),
      )

      undoToast(
        `${removed.title.trim() || 'Story'} deleted`,
        () => {
          const pending = deleteTimers.current.get(id)
          if (pending) window.clearTimeout(pending)
          deleteTimers.current.delete(id)
          void saveProject(removed)
          setProjects((previous) =>
            previous.some((project) => project.id === id) ? previous : [removed, ...previous],
          )
          notify('Story is back')
        },
        8000,
      )
    },
    [notify, undoToast],
  )

  /**
   * Cartoons save themselves 350 ms after a change, like stories.
   *
   * Undo is per cartoon and coalesced: repeated edits within 600 ms (a drag, a
   * typed word) collapse into one step, so "undo" goes back to the last thing she
   * started, not every pixel of a drag.
   */
  const updateCartoon = useCallback((cartoon: Cartoon) => {
    setCartoons((previous) => previous.map((item) => (item.id === cartoon.id ? cartoon : item)))
    setSavedAt(Date.now())
    const timers = saveTimers.current
    const pending = timers.get(cartoon.id)
    if (pending) window.clearTimeout(pending)
    timers.set(
      cartoon.id,
      window.setTimeout(() => {
        timers.delete(cartoon.id)
        void saveCartoon(cartoon).catch(() => {
          setSaveError('This cartoon is too big to save.')
        })
      }, 350),
    )
  }, [])

  /** Tells the history "the next change starts a new step". */
  const checkpointCartoon = useCallback((id: string) => {
    const entry = history.current.get(id)
    if (entry) entry.last = 0
  }, [])

  const pushHistory = useCallback((cartoon: Cartoon) => {
    const entry = history.current.get(cartoon.id) ?? { past: [], last: 0 }
    const now = Date.now()
    // A drag fires many edits; keep only the version before it started.
    if (now - entry.last > 600) {
      entry.past.push(cartoon)
      if (entry.past.length > 40) entry.past.shift()
    }
    entry.last = now
    history.current.set(cartoon.id, entry)
  }, [])

  const undoCartoon = useCallback(
    (id: string) => {
      const entry = history.current.get(id)
      const previous = entry?.past.pop()
      if (!previous) {
        notify('Nothing to undo')
        return
      }
      entry!.last = 0
      setCartoons((current) => current.map((item) => (item.id === id ? previous : item)))
      void saveCartoon(previous)
      notify('Undone')
    },
    [notify],
  )

  const removeCartoon = useCallback(
    (id: string) => {
      const removed = cartoonsRef.current.find((cartoon) => cartoon.id === id)
      if (!removed) return
      setCartoons((previous) => previous.filter((cartoon) => cartoon.id !== id))
      navigate('#/cartoons')
      history.current.delete(id)

      deleteTimers.current.set(
        id,
        window.setTimeout(() => {
          deleteTimers.current.delete(id)
          void deleteCartoon(id)
        }, 6000),
      )

      undoToast(
        `${removed.title.trim() || 'Cartoon'} deleted`,
        () => {
          const pending = deleteTimers.current.get(id)
          if (pending) window.clearTimeout(pending)
          deleteTimers.current.delete(id)
          void saveCartoon(removed)
          setCartoons((previous) =>
            previous.some((cartoon) => cartoon.id === id) ? previous : [removed, ...previous],
          )
          notify('Cartoon is back')
        },
        8000,
      )
    },
    [notify, undoToast],
  )

  const upsertCharacter = useCallback(async (character: Character) => {
    await saveCharacter(character)
    setCharacters((previous) => {
      const exists = previous.some((item) => item.id === character.id)
      return exists
        ? previous.map((item) => (item.id === character.id ? character : item))
        : [...previous, character]
    })
    notify('Character saved')
  }, [notify])

  const upsertMove = useCallback(
    async (move: Move) => {
      await saveMove(move)
      setMoves((previous) =>
        previous.some((item) => item.id === move.id)
          ? previous.map((item) => (item.id === move.id ? move : item))
          : [...previous, move],
      )
      notify(`${move.name || 'Move'} saved`)
    },
    [notify],
  )

  /**
   * A deleted move is detached from every actor, not left dangling.
   *
   * The actor keeps its plain motion, which is always real, so a scene never freezes
   * because a move went away.
   */
  const removeMove = useCallback(
    (id: string) => {
      const removed = moves.find((item) => item.id === id)
      if (!removed) return
      setMoves((previous) => previous.filter((item) => item.id !== id))
      const before = cartoons
      const detached = detachMove(before, id)
      setCartoons(detached)
      for (const [index, cartoon] of detached.entries()) {
        if (cartoon !== before[index]) void saveCartoon(cartoon)
      }
      deleteTimers.current.set(
        id,
        window.setTimeout(() => {
          deleteTimers.current.delete(id)
          void deleteMove(id)
        }, 6000),
      )
      undoToast(`${removed.name || 'Move'} deleted`, () => {
        const pending = deleteTimers.current.get(id)
        if (pending) window.clearTimeout(pending)
        deleteTimers.current.delete(id)
        setMoves((previous) =>
          previous.some((item) => item.id === id) ? previous : [...previous, removed],
        )
        setCartoons(before)
        for (const cartoon of before) void saveCartoon(cartoon)
        void saveMove(removed)
        notify(`${removed.name || 'Move'} is back`)
      })
    },
    [cartoons, moves, notify, undoToast],
  )

  const keepScene = useCallback(
    async (scene: SavedScene) => {
      await saveSavedScene(scene)
      setSavedScenes((previous) =>
        previous.some((item) => item.id === scene.id)
          ? previous.map((item) => (item.id === scene.id ? scene : item))
          : [...previous, scene],
      )
      notify(`Kept “${scene.name}”`)
    },
    [notify],
  )

  const removeScene = useCallback(
    (id: string) => {
      const removed = savedScenes.find((item) => item.id === id)
      if (!removed) return
      setSavedScenes((previous) => previous.filter((item) => item.id !== id))
      deleteTimers.current.set(
        id,
        window.setTimeout(() => {
          deleteTimers.current.delete(id)
          void deleteSavedScene(id)
        }, 6000),
      )
      undoToast(`${removed.name} deleted`, () => {
        const pending = deleteTimers.current.get(id)
        if (pending) window.clearTimeout(pending)
        deleteTimers.current.delete(id)
        setSavedScenes((previous) =>
          previous.some((item) => item.id === id) ? previous : [...previous, removed],
        )
        void saveSavedScene(removed)
        notify(`${removed.name} is back`)
      })
    },
    [notify, savedScenes, undoToast],
  )

  const upsertProp = useCallback(async (prop: Prop) => {
    await saveProp(prop)
    setProps((previous) =>
      previous.some((item) => item.id === prop.id)
        ? previous.map((item) => (item.id === prop.id ? prop : item))
        : [...previous, prop],
    )
    notify(`${prop.name} saved`)
  }, [notify])

  const upsertBackdrop = useCallback(async (backdrop: Backdrop) => {
    await saveBackdrop(backdrop)
    setBackdrops((previous) =>
      previous.some((item) => item.id === backdrop.id)
        ? previous.map((item) => (item.id === backdrop.id ? backdrop : item))
        : [...previous, backdrop],
    )
    notify(`${backdrop.name} saved`)
  }, [notify])

  /**
   * Props and backdrops are deferred deletes with a real Undo, like characters.
   *
   * Cartoons are told: a prop that is gone must not stay painted in a scene, and a
   * scene using a deleted backdrop falls back to its named background.
   */
  const removeProp = useCallback(
    (id: string) => {
      const removed = props.find((item) => item.id === id)
      if (!removed) return
      setProps((previous) => previous.filter((item) => item.id !== id))
      const before = cartoons
      const pruned = before.map((cartoon) => pruneActor(cartoon, id))
      setCartoons(pruned)
      for (const [index, cartoon] of pruned.entries()) {
        if (cartoon !== before[index]) void saveCartoon(cartoon)
      }
      deleteTimers.current.set(
        id,
        window.setTimeout(() => {
          deleteTimers.current.delete(id)
          void deleteProp(id)
        }, 6000),
      )
      undoToast(`${removed.name} deleted`, () => {
        const pending = deleteTimers.current.get(id)
        if (pending) window.clearTimeout(pending)
        deleteTimers.current.delete(id)
        setProps((previous) =>
          previous.some((item) => item.id === id) ? previous : [...previous, removed],
        )
        setCartoons(before)
        for (const cartoon of before) void saveCartoon(cartoon)
        void saveProp(removed)
        notify(`${removed.name} is back`)
      })
    },
    [cartoons, notify, props, undoToast],
  )

  const removeBackdrop = useCallback(
    (id: string) => {
      const removed = backdrops.find((item) => item.id === id)
      if (!removed) return
      setBackdrops((previous) => previous.filter((item) => item.id !== id))
      const before = cartoons
      const cleared = before.map((cartoon) => clearBackdrop(cartoon, id))
      setCartoons(cleared)
      for (const [index, cartoon] of cleared.entries()) {
        if (cartoon !== before[index]) void saveCartoon(cartoon)
      }
      deleteTimers.current.set(
        id,
        window.setTimeout(() => {
          deleteTimers.current.delete(id)
          void deleteBackdrop(id)
        }, 6000),
      )
      undoToast(`${removed.name} deleted`, () => {
        const pending = deleteTimers.current.get(id)
        if (pending) window.clearTimeout(pending)
        deleteTimers.current.delete(id)
        setBackdrops((previous) =>
          previous.some((item) => item.id === id) ? previous : [...previous, removed],
        )
        setCartoons(before)
        for (const cartoon of before) void saveCartoon(cartoon)
        void saveBackdrop(removed)
        notify(`${removed.name} is back`)
      })
    },
    [backdrops, cartoons, notify, undoToast],
  )

  const removeCharacter = useCallback(
    (id: string) => {
      // Deferred so "Undo" is real: the data stays put until the toast expires.
      const removed = charactersRef.current.find((item) => item.id === id)
      if (!removed) return
      const previousProjects = projectsRef.current
      const stripped = removeCharacterFromProjects(previousProjects, id)

      // Cartoons lose the actors who no longer exist, so nothing dangles.
      const previousCartoons = cartoonsRef.current
      const remainingIds = charactersRef.current
        .filter((character) => character.id !== id)
        .map((character) => character.id)
      const pruned = previousCartoons.map((cartoon) => pruneCartoon(cartoon, remainingIds))
      for (const [index, cartoon] of pruned.entries()) {
        if (cartoon !== previousCartoons[index]) void saveCartoon(cartoon)
      }

      setCharacters((previous) => previous.filter((character) => character.id !== id))
      setProjects(stripped)
      setCartoons(pruned)
      for (const project of stripped) void saveProject(project)

      const undo = () => {
        // Cancel the pending hard delete first, or it would remove her anyway.
        const pending = deleteTimers.current.get(id)
        if (pending) window.clearTimeout(pending)
        deleteTimers.current.delete(id)
        setCharacters((previous) =>
          previous.some((item) => item.id === id) ? previous : [...previous, removed],
        )
        setProjects(previousProjects)
        for (const project of previousProjects) void saveProject(project)
        setCartoons(previousCartoons)
        for (const cartoon of previousCartoons) void saveCartoon(cartoon)
        void saveCharacter(removed)
        notify(`${removed.name} is back`)
      }

      deleteTimers.current.set(
        id,
        window.setTimeout(() => {
          deleteTimers.current.delete(id)
          void deleteCharacter(id)
        }, 6000),
      )
      undoToast(`${removed.name} deleted`, undo)
    },
    [notify, undoToast],
  )

  /** Bones are saved quietly: she drags several dots while fitting a pose. */
  const updateRig = useCallback(async (id: string, rig: Rig) => {
    const current = charactersRef.current.find((item) => item.id === id)
    if (!current) return
    const next: Character = { ...current, rig, updatedAt: Date.now() }
    const updated = charactersRef.current.map((item) => (item.id === id ? next : item))
    charactersRef.current = updated
    setCharacters(updated)
    await saveCharacter(next)
  }, [])

  /** A saved pose becomes the character's picture inside stories and the PDF. */
  const updatePose = useCallback(
    async (id: string, pose: Blob) => {
      const current = charactersRef.current.find((item) => item.id === id)
      if (!current) return
      const next: Character = { ...current, pose, updatedAt: Date.now() }
      const updated = charactersRef.current.map((item) => (item.id === id ? next : item))
      charactersRef.current = updated
      setCharacters(updated)
      await saveCharacter(next)
      notify('Pose saved for your stories')
    },
    [notify],
  )

  const publish = useCallback(
    async (project: Project) => {
      setBusy(true)
      try {
        // Loaded on demand: the PDF engine is the heaviest part of the app.
        const { exportStorybook } = await import('./lib/pdf')
        const pdf = await exportStorybook(project, characters, author)
        const filename = `${slugify(project.title)}-mustacreates.pdf`
        downloadBlob(pdf, filename)
        notify('Storybook saved as a PDF')
      } catch {
        notify("Couldn't make the PDF. Try again?")
      } finally {
        setBusy(false)
      }
    },
    [author, characters, notify],
  )

  /**
   * The picture-book export: one PNG per page, straight into the share sheet.
   *
   * A PDF on a shared phone is a grey document icon with no preview; pictures show
   * up in WhatsApp and the gallery, and are the thing she actually wants to send.
   */
  const publishPictures = useCallback(
    async (project: Project) => {
      setBusy(true)
      setBusyNote('')
      try {
        const { exportPagePictures } = await import('./components/pagePicture')
        const pages = await exportPagePictures(project, characters, author, (done, total) => {
          setBusyNote(done < total ? `Making picture ${done} of ${total}…` : 'Packing them up…')
        })
        const title = storyTitle(project)
        const slug = slugify(project.title)
        const bundle = await makeZip(pages.map((page) => ({ name: page.name, data: page.blob })))
        const where = await shareOrBundle(
          pages,
          title,
          { blob: bundle, filename: `${slug}-pictures.zip` },
        )
        notify(where === 'shared' ? 'Ready to share' : 'Pictures saved')
      } catch {
        notify("Couldn't make the pictures. Try again?")
      } finally {
        setBusy(false)
        setBusyNote('')
      }
    },
    [author, characters, notify],
  )

  const shareCartoon = useCallback(
    async (target: Cartoon) => {
      setBusy(true)
      setBusyNote('Making cartoon picture…')
      try {
        const { exportCartoonStrip } = await import('./components/cartoonExport')
        const blob = await exportCartoonStrip(target, characters, props, backdrops, moves, author)
        const title = target.title.trim() || 'My cartoon'
        const slug = slugify(title)
        await shareOrDownload(blob, `${slug}.png`, title)
        notify('Ready to share')
      } catch {
        notify("Couldn't share the cartoon. Try again?")
      } finally {
        setBusy(false)
        setBusyNote('')
      }
    },
    [author, backdrops, characters, moves, notify, props],
  )

  const addDrawnCharacter = useCallback(
    async (blob: Blob): Promise<Character> => {
      const now = Date.now()
      const created: Character = {
        id: crypto.randomUUID(),
        name: pickName(characters.map((c) => c.name)),
        sprite: blob,
        rig: null,
        pose: null,
        age: '',
        powers: '',
        fear: '',
        notes: '',
        createdAt: now,
        updatedAt: now,
      }
      await saveCharacter(created)
      setCharacters((prev) => [...prev, created])
      // No automatic 66 MB pose-model download on a shared phone. The instant
      // silhouette rig still runs; the big helper is opt-in in the animator.
      return created
    },
    [characters],
  )

  const addDrawnProp = useCallback(async (blob: Blob): Promise<Prop> => {
    const now = Date.now()
    const created: Prop = {
      id: crypto.randomUUID(),
      name: 'Thing',
      sprite: blob,
      createdAt: now,
      updatedAt: now,
    }
    await saveProp(created)
    setProps((prev) => [...prev, created])
    return created
  }, [])

  const addDrawnBackdrop = useCallback(async (blob: Blob): Promise<Backdrop> => {
    const now = Date.now()
    const created: Backdrop = {
      id: crypto.randomUUID(),
      name: 'My place',
      image: blob,
      createdAt: now,
      updatedAt: now,
    }
    await saveBackdrop(created)
    setBackdrops((prev) => [...prev, created])
    return created
  }, [])

  const autoCreatingCartoonRef = useRef(false)
  useEffect(() => {
    if (!ready || cartoons.length > 0 || autoCreatingCartoonRef.current) return
    autoCreatingCartoonRef.current = true
    const created = newCartoon()
    setCartoons([created])
    void saveCartoon(created)
  }, [cartoons.length, ready])

  const activeCartoon =
    cartoons.length > 0
      ? [...cartoons].sort((a, b) => b.updatedAt - a.updatedAt)[0]
      : null

  const importBackup = useCallback(
    async (file: File) => {
      try {
        const data = await readBackup(file)
        for (const project of data.projects) await saveProject(project)
        for (const character of data.characters) await saveCharacter(character)
        // Backup v2 carries scenes; they are read as one-shot cartoons.
        for (const cartoon of data.cartoons) await saveCartoon(cartoon)
        const mergedProjects = mergeById(projectsRef.current, data.projects)
        const mergedCharacters = mergeById(charactersRef.current, data.characters)
        const mergedCartoons = mergeById(cartoonsRef.current, data.cartoons)
        projectsRef.current = mergedProjects
        charactersRef.current = mergedCharacters
        cartoonsRef.current = mergedCartoons
        setProjects(mergedProjects)
        setCharacters(mergedCharacters)
        setCartoons(mergedCartoons)
        if (data.author) {
          setAuthor(data.author)
          try {
            localStorage.setItem(AUTHOR_KEY, data.author)
          } catch {
            // storage may be unavailable
          }
        }
        notify('Studio restored')
      } catch (error) {
        notify(error instanceof Error ? error.message : "That file didn't work")
      }
    },
    [notify],
  )

  /** Names a drawing on the spot, so a new character is not stuck with the deck name. */
  const renameCharacter = useCallback(async (id: string, name: string) => {
    const current = charactersRef.current.find((item) => item.id === id)
    const clean = name.trim()
    if (!current || !clean) return
    const next = { ...current, name: clean, updatedAt: Date.now() }
    const updated = charactersRef.current.map((item) => (item.id === id ? next : item))
    charactersRef.current = updated
    setCharacters(updated)
    await saveCharacter(next)
  }, [])

  const changeAuthor = useCallback((value: string) => {
    setAuthor(value)
    try {
      localStorage.setItem(AUTHOR_KEY, value)
    } catch {
      // storage may be unavailable
    }
  }, [])

  const storyId = route.startsWith('#/story/')
    ? decodeURIComponent(route.slice('#/story/'.length))
    : null
  const project = storyId ? projects.find((item) => item.id === storyId) ?? null : null
  const readingId = route.startsWith('#/read/')
    ? decodeURIComponent(route.slice('#/read/'.length))
    : null
  const reading = readingId ? projects.find((item) => item.id === readingId) ?? null : null
  const animateId = route.startsWith('#/animate')
    ? decodeURIComponent(route.slice('#/animate/'.length)) || null
    : null
  const cartoonId = route.startsWith('#/cartoon/')
    ? decodeURIComponent(route.slice('#/cartoon/'.length)) || null
    : null
  const cartoon = cartoonId ? cartoons.find((item) => item.id === cartoonId) ?? null : null
  const watchingId = route.startsWith('#/watch/')
    ? decodeURIComponent(route.slice('#/watch/'.length)) || null
    : null
  const watching = watchingId ? cartoons.find((item) => item.id === watchingId) ?? null : null
  /**
   * Old links (#/cast, #/world, #/things) all mean "your things" now. Keeping them
   * working means a bookmark or a link in a note she saved still opens something.
   */
  const view = route.startsWith('#/things') || route.startsWith('#/world') || route.startsWith('#/cast')
    ? 'things'
    : route.startsWith('#/animate')
      ? 'animate'
      : route.startsWith('#/cartoons') || route.startsWith('#/cartoon/')
        ? 'cartoons'
        : route.startsWith('#/shelf')
          ? 'shelf'
          : 'studio'
  const editingCharacter =
    sheet?.kind === 'character' ? characters.find((item) => item.id === sheet.id) ?? null : null

  // "Draw someone" from Cartoons: open the sheet inline, then come straight back
  // here on save. The old path sent her to the Cast tab and left her to find her
  // own way back, which is where a first cartoon died.
  const [returnTo, setReturnTo] = useState<string | null>(null)
  useEffect(() => {
    if (route !== '#/cast/new') return
    setReturnTo('#/cartoons')
    setSheet({ kind: 'character', id: null })
    navigate('#/cast')
  }, [route])

  if (!ready) return <div className="boot">Opening the studio…</div>

  // Reading takes over the screen: no tabs, no editor chrome.
  if (reading) {
    return <Reader project={reading} characters={characters} author={author} />
  }
  if (watching) {
    return (
      <Watch
        cartoon={watching}
        characters={characters}
        props={props}
        backdrops={backdrops}
        moves={moves}
        onShare={() => void shareCartoon(watching)}
        sharing={busy}
      />
    )
  }

  return (
    <div className={`app ${project || cartoon ? 'in-editor' : ''}`}>
      <header className="topbar">
        <a className="brand" href="#/">
          <span className="mark" aria-hidden="true">
            M
          </span>
          <span>
            <span className="brand-name">MustaCreates</span>
            <span className="brand-sub">cartoon studio</span>
          </span>
        </a>
        <button
          className="icon-btn"
          onClick={() => setSheet({ kind: 'settings' })}
          aria-label="Studio settings"
        >
          ⚙
        </button>
      </header>

      {offline && (
        <div className="banner banner-offline" role="status">
          Offline — everything still saves on this phone.
        </div>
      )}
      {saveError && (
        <div className="banner banner-error" role="alert">
          <span>{saveError}</span>
          <button className="banner-close" onClick={() => setSaveError('')} aria-label="Dismiss">
            ✕
          </button>
        </div>
      )}

      <main className="content">
        {project ? (
          <Editor
            project={project}
            characters={characters}
            savedAt={savedAt}
            busy={busy}
            busyNote={busyNote}
            onChange={updateProject}
            onDelete={() => removeProject(project.id)}
            onPublish={() => void publish(project)}
            onPictures={() => void publishPictures(project)}
            onUndo={(message, run) => undoToast(message, run)}
          />
        ) : cartoon ? (
          <CartoonEditor
            key={cartoon.id}
            cartoon={cartoon}
            characters={characters}
            props={props}
            backdrops={backdrops}
            moves={moves}
            savedScenes={savedScenes}
            onKeepScene={(scene) => void keepScene(scene)}
            onChange={(next) => {
              pushHistory(cartoon)
              updateCartoon(next)
            }}
            onCheckpoint={() => checkpointCartoon(cartoon.id)}
            onDelete={() => removeCartoon(cartoon.id)}
            onPlay={() => navigate(`#/watch/${cartoon.id}`)}
            canUndo={(history.current.get(cartoon.id)?.past.length ?? 0) > 0}
            onUndo={() => undoCartoon(cartoon.id)}
          />
        ) : view === 'things' ? (
          <World
            characters={characters}
            props={props}
            backdrops={backdrops}
            moves={moves}
            savedScenes={savedScenes}
            onOpenPerson={(id) => setSheet({ kind: 'character', id })}
            onCreatePerson={() => setSheet({ kind: 'character', id: null })}
            onCreateProp={() => setSheet({ kind: 'prop', id: null })}
            onOpenProp={(id) => setSheet({ kind: 'prop', id })}
            onDeleteProp={removeProp}
            onCreateBackdrop={() => setSheet({ kind: 'backdrop', id: null })}
            onOpenBackdrop={(id) => setSheet({ kind: 'backdrop', id })}
            onDeleteBackdrop={removeBackdrop}
            onCreateMove={() => setSheet({ kind: 'move', id: null })}
            onOpenMove={(id) => setSheet({ kind: 'move', id })}
            onDeleteMove={removeMove}
            onDeleteScene={removeScene}
          />
        ) : view === 'animate' ? (
          <Animator
            characters={characters}
            selectedId={animateId}
            onSelect={(id) => navigate(`#/animate/${id}`)}
            onRig={(id, rig) => void updateRig(id, rig)}
            onPose={(id, pose) => void updatePose(id, pose)}
          />
        ) : view === 'cartoons' ? (
          <Cartoons
            cartoons={cartoons}
            characters={characters}
            moves={moves}
            onCreate={() => void createCartoon()}
            onOpen={(id) => navigate(`#/cartoon/${id}`)}
            onPlay={(id) => navigate(`#/watch/${id}`)}
            onDelete={removeCartoon}
          />
        ) : view === 'shelf' ? (
          <Shelf
            projects={projects}
            cartoons={cartoons}
            characters={characters}
            moves={moves}
            onCreateStory={() => void createProject()}
            onCreateCartoon={() => {
              // A first cartoon needs a cast; the editor's own empty state is a wall.
              if (characters.length === 0) {
                setSheet({ kind: 'character', id: null })
                notify('Draw someone first — then a cartoon can star her.')
                return
              }
              void createCartoon()
            }}
            onNewCharacter={() => setSheet({ kind: 'character', id: null })}
            onOpenStory={(id) => navigate(`#/story/${id}`)}
            onReadStory={(id) => navigate(`#/read/${id}`)}
            onOpenCartoon={(id) => navigate(`#/cartoon/${id}`)}
            onPlayCartoon={(id) => navigate(`#/watch/${id}`)}
            onOpenThings={() => navigate('#/things')}
          />
        ) : activeCartoon ? (
          <Studio
            key={activeCartoon.id}
            cartoon={activeCartoon}
            characters={characters}
            props={props}
            backdrops={backdrops}
            moves={moves}
            busy={busy}
            canUndo={(history.current.get(activeCartoon.id)?.past.length ?? 0) > 0}
            onUndo={() => undoCartoon(activeCartoon.id)}
            onChange={(next) => {
              pushHistory(activeCartoon)
              updateCartoon(next)
            }}
            onCheckpoint={() => checkpointCartoon(activeCartoon.id)}
            onPlay={() => navigate(`#/watch/${activeCartoon.id}`)}
            onShare={() => void shareCartoon(activeCartoon)}
            onNewCartoon={() => {
              const created = newCartoon()
              setCartoons((prev) => [created, ...prev])
              void saveCartoon(created)
            }}
            onCreateCharacter={addDrawnCharacter}
            onCreateProp={addDrawnProp}
            onCreateBackdrop={addDrawnBackdrop}
            onKeepScene={(scene) => void keepScene(scene)}
            onRenameCharacter={(id, name) => void renameCharacter(id, name)}
          />
        ) : (
          <div className="boot">Opening the studio…</div>
        )}
      </main>

      {sheet?.kind === 'settings' && (
        <SettingsSheet
          author={author}
          onAuthor={changeAuthor}
          projects={projects}
          characters={characters}
          cartoons={cartoons}
          onImport={(file) => void importBackup(file)}
          onNotify={notify}
          onClose={() => setSheet(null)}
        />
      )}

      {sheet?.kind === 'character' && (
        <CharacterSheet
          character={editingCharacter}
          onClose={() => setSheet(null)}
          onSave={(character) => {
            void upsertCharacter(character)
            if (returnTo) {
              const back = returnTo
              setReturnTo(null)
              navigate(back)
            }
          }}
          onDelete={(id) => void removeCharacter(id)}
        />
      )}

      {sheet?.kind === 'prop' && (
        <PropSheet
          prop={sheet.id ? props.find((item) => item.id === sheet.id) ?? null : null}
          onClose={() => setSheet(null)}
          onSave={(prop) => void upsertProp(prop)}
        />
      )}

      {sheet?.kind === 'move' && (
        <MoveSheet
          move={sheet.id ? moves.find((item) => item.id === sheet.id) ?? null : null}
          onClose={() => setSheet(null)}
          onSave={(move) => {
            const clean = adoptMove(move)
            if (clean) void upsertMove(clean)
          }}
        />
      )}

      {sheet?.kind === 'backdrop' && (
        <BackdropSheet
          backdrop={sheet.id ? backdrops.find((item) => item.id === sheet.id) ?? null : null}
          onClose={() => setSheet(null)}
          onSave={(backdrop) => void upsertBackdrop(backdrop)}
        />
      )}

      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>
          {undoAction && (
            <button
              type="button"
              className="toast-undo"
              onClick={() => undoAction.run()}
            >
              {undoAction.label}
            </button>
          )}
        </div>
      )}
    </div>
  )
}
