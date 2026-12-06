# AGENTS.md — working on MustaCreates

This file is for coding agents (and humans) working on this repository. Read it
before making changes.

## Project

MustaCreates is a pocket story and cartoon studio PWA for one user. Offline
first, runs on a shared Android phone. No backend, no accounts, no AI at
runtime. Only `pdf-lib` ships at runtime besides React.

## Commands

```bash
npm run dev          # Vite dev server on 127.0.0.1:5173
npm run build        # tsc --noEmit && vite build  (must be green before finishing)
npm test             # vitest run
npm run test:e2e     # playwright test (msedge, port 4175)
npm run smoke        # checks the built bundle is served
npm run verify       # build + test + smoke + e2e
```

Always run at least `npm run build` and `npm test` after a change. For UI work,
also run the affected e2e spec. `npm run verify` is the full gate.

## Structure

- `src/App.tsx` — hash routing (`#/`, `#/cast`, `#/story/:id`, `#/read/:id`,
  `#/animate`, `#/animate/:id`, `#/cartoons`, `#/cartoon/:id`), global state,
  autosave, backup import.
- `src/db.ts` — IndexedDB v2, three stores: `projects`, `characters`, `scenes`.
- `src/types.ts` — `Character`, `StoryPage`, `Project`. `Character.rig` and
  `Character.pose` are optional and may be `null`.
- `src/lib/scene.ts` — the cartoon model (`Scene`, `Actor`, backgrounds) as
  plain numbers; see `docs/cartoons.md`.
- `src/components/` — `CharacterSheet`, `SketchPad`, `AnimStage`, `SceneStage`,
  `SettingsSheet`, plus `stage.ts` (shared canvas renderer used by the animator,
  pose saving and cartoon actors), `actorAssets.ts` (per-character layouts for a
  scene) and `pagePicture.ts` (renders story pages as shareable PNGs).
- `src/screens/` — `Shelf`, `Cast`, `Editor`, `Reader`, `Animator`, `Cartoons`,
  `CartoonEditor`.
- `src/hooks/` — `useDictation` (optional Web Speech dictation), `useNarration`
  ("Read to me" in the reader, via the phone's own `speechSynthesis`).
- `src/lib/` — pure helpers. Keep canvas/DOM out of here so they stay testable
  in Node. `sketch.ts`, `rig.ts`, `motions.ts`, `pixels.ts`, `image.ts`,
  `pages.ts`, `wrap.ts`, `zip.ts`, `title.ts`, `backupState.ts`, `names.ts`,
  `narrate.ts`, `scene.ts`, `backup.ts`, `pdf.ts`, `files.ts`, `router.ts`,
  `slug.ts`, `format.ts`, `blobUrl.ts`.
- `scripts/smoke.mjs` — serves the production build and checks every PWA asset.
- `tests/` — Vitest unit tests. `tests/e2e/` — Playwright specs. `tests/helpers/`
  holds the PDF text reader.

## Conventions

- TypeScript strict, `noUnusedLocals`, `noUnusedParameters`. Unused imports or
  locals are errors, not warnings.
- Prefer editing existing files. Keep changes minimal and scoped to the request.
- Pure maths lives in `src/lib/*.ts` with no DOM/canvas, so it can be unit tested
  in Node. Canvas work lives in components.
- Storage writes are async and debounced (350 ms) in `App.tsx` via `updateProject`
  and `updateScene`. `updateRig` saves quietly (no toast) because bones are dragged
  repeatedly.
- Autosave flushes on `pagehide` and `visibilitychange` (hidden). Do not remove
  this; offline reloads depend on it.
- Hash routing only — no server-side routes. `navigate()` sets `window.location.hash`.
- Backup format is JSON with base64 data URLs for sprites; `BACKUP_VERSION = 2`
  adds cartoons (`scenes`). It must keep reading version 1 files.

## Testing notes

- Unit tests run in Node (`vitest.config.ts` sets `environment: 'node'`).
  `fake-indexeddb` is imported directly by `tests/db.test.ts`.
- E2E uses Playwright with `channel: 'msedge'`, `workers: 1`,
  `reuseExistingServer: true`, port 4175. Mouse-based specs drive the real UI.
- Touch tests (`sketch-touch.spec.ts`) use CDP `Input.dispatchTouchEvent` via a
  real browser context. Do not weaken the pointer guards in `SketchPad` without
  updating those tests.
- When verifying, capture exit codes without piping away the status, e.g.
  `cmd > /tmp/x.log 2>&1; echo EXIT=$?`.

## Key invariants

- `strokeDots` spacing default is 2 px; the e2e sketch test expects 250 dots for
  a 500 px stroke at 2 px spacing.
- `penWidth(base, 0.5) === base` exactly (half pressure = chosen size). This is
  asserted by `tests/sketch.test.ts`.
- `SKETCH_COLORS` first entry must stay `{ value: '#1b1726', name: 'ink' }` and
  `SKETCH_SIZES` must stay 3 entries ascending.
- `readRig` returns `null` for any incomplete/NaN rig; the stage falls back to
  `DEFAULT_RIG`.
- `solveRig` with `restPose()` returns the rig unchanged (identity).
- `skinMesh` with a rest pose returns the mesh vertices unchanged.
- Motion poses loop exactly: `poseAt(name, 0) === poseAt(name, cycle)`.
- Scene positions and sizes are fractions of the stage (0..1); every drag is
  clamped. A scene stores no images, only ids and numbers.
- IndexedDB is version 2 (adds `scenes`); backups are version 2 and must still
  read version 1 files.
- Every `kind: 'whole'` motion must return `angles: {}`. That is what lets a
  cape, crown or puddle animate without a skeleton.
- `fitRig` must return `null` for anything that is not a body (wider than tall,
  or a head as wide as the chest). A wrong guess is worse than no skeleton.

## Adding a motion

1. Add the name to `MotionName` in `src/lib/motions.ts`.
2. Add an entry to `MOTIONS` with a `kind`:
   - `'whole'` moves the drawing as one piece. It must return `angles: {}` so it
     works on objects, clothes and characters without bones.
   - `'bones'` bends the skeleton; it is only offered once a rig is fitted.
3. Add a branch in `poseAt` returning a `Pose`.
4. Nothing else for the animator: the buttons are driven by `MOTIONS` and
   `motionsFor()`. To offer it on a cartoon stage, add it to `SCENE_MOTIONS` in
   `src/lib/scene.ts` with `needsBones`.
5. Add unit coverage in `tests/rig.test.ts` if the motion has a notable
   invariant (like jump lifting the figure).

## Adding a colour

Append to `SKETCH_COLORS` in `src/lib/sketch.ts`. Names must match `/^[a-z]+$/`,
values `/^#[0-9a-f]{6}$/`. The first swatch stays `ink`.

## Deletes and undo

Character deletes go through `removeCharacter` in `src/App.tsx`, which hides her
immediately and schedules the real IndexedDB delete 6 s later. "Undo" cancels that
timer (`deleteTimers`) and restores the character *and* the stories she was in, so
restoring is genuinely lossless. Never make a delete immediate without adding a
replacement escape hatch; this app is used by a child on a shared phone.

## Story page pictures

`StoryPage.starCharacterId` picks who is drawn large on a page; `pageStar()` in
`src/lib/pages.ts` resolves it and falls back to `cast[0]`. The PDF draws the star
big with the rest of the cast as small chips. When editing casts, keep passing the
star role on (`togglePageCast`, `removeCharacterFromProjects`) instead of leaving a
dangling id.

## Exports

Two exports, both lazy-loaded so the main bundle stays small:

- **Pictures** (`src/components/pagePicture.ts` + "Share pictures"): one 1080x1440
  PNG per page with the star big and the words fitted underneath, handed to the
  share sheet as separate files. With no share sheet it downloads a store-only ZIP
  (`src/lib/zip.ts`). This is the primary export: on a shared Android phone a PDF is
  a grey icon with no preview, while pictures show in WhatsApp and the gallery.
- **PDF** (`src/lib/pdf.ts` + the small "PDF" button): for printing and keeping. It
  downloads, it does not share. There is deliberately no second share-PDF button;
  three export buttons confused things and two of them made the same file.

Text fitting is the pure `fitText`/`wrapText` in `src/lib/wrap.ts`, so wrapping is
unit tested without a DOM. Do not add a video export without keeping pictures as the
fallback: MediaRecorder H.264 capture is unreliable on mid-range Android.

## Reading and undo

- `#/read/:id` is `src/screens/Reader.tsx`: full-screen pages, tap or arrow keys to
  turn, Escape to close. Reading must never require entering the editor first — both
  the shelf card and the editor have a Read button. A reload of `#/read/...` works
  because routes are hash-only.
- Every destructive action is undoable through `undoToast` in `src/App.tsx`, which
  takes an optional duration. Character and story deletes are *deferred* (the real
  IndexedDB delete waits for the toast), so Undo restores the data rather than a
  shell. Page deletes restore the whole previous page list, keeping its position.
  Do not add `window.confirm`: a child dismisses it without reading.
- `updateProject` surfaces save failures in a red banner. A full disk must never look
  like a successful save.
- Untitled stories are named "My story" by `storyTitle()` in `src/lib/title.ts`; never
  hand-write a fallback, or the shelf, reader, PDF and page pictures drift apart.
- Blank characters are named from `NAME_DECK` in `src/lib/names.ts`. `pickName()` is
  what gets *saved* (see `CharacterSheet`); `characterLabel()` is what gets *shown*,
  and is stable per id so a card never renames itself between renders. Never print
  "Unnamed".
- "Read to me" uses `useNarration` + `chunkForSpeech` (`src/lib/narrate.ts`). Android
  drops the tail of long utterances, so pages are spoken in sentence-sized chunks;
  keep the chunking pure and under ~180 characters per chunk.

## Performance

Target is a shared Android phone. Keep the main bundle small (pdf-lib is lazy
loaded). The animation stage is a 640 px canvas with a 9x11 skinning grid
(216 triangles); do not raise the grid density without profiling.

## Cartoons

A cartoon is a `Scene` from `src/lib/scene.ts`: a background name, a list of
`Actor`s and one speech bubble. It stores no images — the drawings stay on the
character — so a scene is a few hundred bytes. `src/screens/Cartoons.tsx` is the
gallery, `src/screens/CartoonEditor.tsx` the stage editor, and
`src/components/SceneStage.tsx` paints every actor each frame through
`paintActor` in `src/components/stage.ts`. Positions are fractions of the stage
(0..1) and every drag is clamped by `moveActor`. Deleting a character prunes
their actors with `pruneScene`; deleting a cartoon is deferred with Undo, like
stories. See `docs/cartoons.md`.

## Data model notes

- `Character.pose` is an optional PNG of a frozen animation frame. Stories, the
  cast grid and the PDF show it instead of `sprite` via `pictureUrl()`.
  Backups carry it as a data URL alongside `sprite`.
- Character details (age, powers, fear, notes) are optional and collapsed behind
  "More about her" in `CharacterSheet`. A blank name gets a friendly name from
  `NAME_DECK`, never "Unnamed".

## Do not

- Do not add a backend, auth, database server, or AI calls at runtime.
- Do not commit secrets or API keys; none are needed for this app.
- Do not weaken tests or add lint/type suppressions to make checks pass.
- Do not deploy or publish without the user asking.
