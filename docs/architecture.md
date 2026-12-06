# Architecture

## Data model

Four entities, all stored in IndexedDB (`src/db.ts`):

- `Project` — `id`, `title`, `pages: StoryPage[]`, `coverCharacterId`, timestamps.
- `StoryPage` — `id`, `text`, `cast: string[]` (character ids on that page),
  optional `starCharacterId`.
- `Character` — `id`, `name`, `age`, `powers`, `fear`, `notes`, `sprite: Blob | null`,
  optional `rig` and `pose`, timestamps.
- `Scene` — a cartoon: `id`, `title`, `actors: Actor[]`, `words`, `speakerId`,
  `background`, timestamps. See [cartoons.md](cartoons.md).

`sprite` is a transparent PNG `Blob`. `rig` is an optional skeleton (see
[animation.md](animation.md)).

## Storage

- IndexedDB database `mustacreates`, version 2, three object stores: `projects`,
  `characters` and `scenes`, keyed by `id`. Version 2 is what adds cartoons to
  an already-installed app without touching the existing stores.
- `saveProject` / `saveCharacter` / `saveScene` use `put`, so they upsert.
- Deleting a character also strips it from every project's `cast`, clears
  `coverCharacterId` where needed (`removeCharacterFromProjects` in `pages.ts`)
  and prunes their actors from every scene (`pruneScene` in `scene.ts`).
- Backups (`src/lib/backup.ts`, version 2) serialise everything to one JSON file,
  encoding sprites and poses as base64 data URLs and including cartoons. Restore
  validates `app === 'MustaCreates'` and still accepts version 1 files.

## Routing

Hash-based, no server routes:

- `#/` — stories shelf
- `#/cast` — cast
- `#/story/:id` — editor
- `#/read/:id` — full-screen reader
- `#/animate` — animator (no character selected)
- `#/animate/:id` — animator with a character
- `#/cartoons` — cartoon gallery
- `#/cartoon/:id` — cartoon editor (stage)

`useRoute()` subscribes to `hashchange`. `navigate()` sets `window.location.hash`.

## Autosave

- `updateProject` and `updateScene` update state immediately and schedule a
  350 ms debounced IndexedDB write per record.
- `updateRig` writes immediately and quietly (no toast), since bones are dragged
  repeatedly.
- On `pagehide` and `visibilitychange` (hidden), `flush()` writes every project
  and every scene. This is what makes offline reloads safe on a phone.
- Deletes (stories, characters, cartoons) are deferred for six seconds so the
  toast's Undo can cancel the real IndexedDB delete and put the data back.

## Offline

- `public/sw.js` (registered in production only) caches assets.
- `public/manifest.webmanifest` + icons make it installable.
- `navigator.storage.persist()` is requested on first load.

## Rendering

- React 18 with `React.StrictMode`. Components use function components + hooks.
- Styles are a single `src/styles.css` (CSS variables for the palette).
- PDF export (`src/lib/pdf.ts`) is dynamically imported so `pdf-lib` stays in
  its own chunk.
