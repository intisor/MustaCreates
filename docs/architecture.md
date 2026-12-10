# Architecture

## Data model

All stored in IndexedDB (`src/db.ts`):

- `Project` — `id`, `title`, `pages: StoryPage[]`, `coverCharacterId`, timestamps.
- `StoryPage` — `id`, `text`, `cast: string[]` (character ids on that page),
  optional `starCharacterId`.
- `Character` — `id`, `name`, `age`, `powers`, `fear`, `notes`, `sprite: Blob | null`,
  optional `rig` and `pose`, timestamps.
- `Cartoon` — `id`, `title`, `shots: Shot[]`, timestamps.
- `Shot` — `id`, `background`, `actors: Actor[]`, `lines: Line[]`, `holdMs`.
- `Actor` — `id`, `characterId`, `x`, `y`, `scale`, `facing`, `motion`.
- `Line` — `id`, `speakerId`, `text`.

See [cartoons.md](cartoons.md) for the cartoon model in full. `sprite` is a
transparent PNG `Blob`; `rig` is an optional skeleton (see
[animation.md](animation.md)). Everything in a shot is fractions of the stage
(0..1) plus ids — a cartoon stores no images.

`Scene` from `src/lib/scene.ts` is the **legacy** cartoon shape. It is kept only so
old records and old backups can be converted with `legacySceneToCartoon`; nothing
new writes a `Scene`.

## Storage

- IndexedDB database `mustacreates`, **version 5**, eight object stores: `projects`,
  `characters`, `cartoons`, `props`, `backdrops`, `moves`, `savedScenes`, and the
  legacy `scenes`, all keyed by `id`.
- Version 2 added `scenes`; version 3 adds `cartoons`; version 4 adds `props` and
  `backdrops`; version 5 adds `moves` and `savedScenes`. Stores are only ever added.
  On upgrade, every v2 scene is
  copied into `cartoons` **inside the upgrade transaction**, keeping its id so a
  repeated run cannot duplicate. The `scenes` store is deliberately left in place
  and never dropped: throwing away her work during an upgrade is the one thing a
  migration must not do.
- `loadCartoons` reads defensively — `readCartoon` repairs or skips a malformed
  record, because a phone can be killed mid-write and one bad record must not empty
  the gallery.
- `saveProject` / `saveCharacter` / `saveCartoon` use `put`, so they upsert.
- Deleting a character also strips it from every project's `cast`, clears
  `coverCharacterId` where needed (`removeCharacterFromProjects` in `pages.ts`) and
  prunes their actors from every cartoon (`pruneCartoon` in `cartoon.ts`), then
  saves the changed cartoons and restores both on Undo.
- Backups (`src/lib/backup.ts`, **version 3**) serialise everything to one JSON
  file, encoding sprites and poses as base64 data URLs and including `cartoons`.
  Restore validates `app === 'MustaCreates'` and still accepts version 1 files
  (projects + characters) and version 2 files (whose `scenes` become one-shot
  cartoons).

## Routing

Hash-based, no server routes:

| Route | Screen |
| --- | --- |
| `#/` | stories shelf |
| `#/cast` | cast |
| `#/story/:id` | story editor |
| `#/read/:id` | full-screen reader |
| `#/animate` | animator (no character selected) |
| `#/animate/:id` | animator with a character |
| `#/cartoons` | cartoon gallery |
| `#/cartoon/:id` | cartoon editor (the stage is the editor) |
| `#/watch/:id` | full-screen cartoon player |

`useRoute()` subscribes to `hashchange`. `navigate()` sets `window.location.hash`.

## Autosave

- `updateProject` and `updateCartoon` update state immediately and schedule a
  350 ms debounced IndexedDB write per record.
- `updateRig` writes immediately and quietly (no toast), since bones are dragged
  repeatedly.
- On `pagehide` and `visibilitychange` (hidden), `flush()` writes every project and
  every cartoon. This is what makes offline reloads safe on a phone.
- Deletes (stories, characters, cartoons) are deferred for six seconds so the
  toast's Undo can cancel the real IndexedDB delete and put the data back.
- Cartoon undo is separate and per cartoon: full snapshots, bounded to 40,
  coalesced over 600 ms so a drag is one step. It lives in memory only, so a reload
  starts a fresh history.

## Offline

- `public/sw.js` (registered in production only) caches assets.
- `public/manifest.webmanifest` + icons make it installable.
- `navigator.storage.persist()` is requested on first load.

## Rendering

- React 18 with `React.StrictMode`. Components use function components + hooks.
- Styles are a single `src/styles.css` (CSS variables for the palette).
- One canvas renderer, `src/components/cartoonRender.ts`, paints the editor stage,
  the filmstrip thumbnails, the gallery cards and the player, so those four views
  cannot drift apart. Bubble layout is pure maths (`layoutBubbles`) and unit tested.
- PDF export (`src/lib/pdf.ts`) is dynamically imported so `pdf-lib` stays in
  its own chunk.
