# AGENTS.md — working on MustaCreates

This file is for coding agents (and humans) working on this repository. Read it
before making changes.

## Project

MustaCreates is a pocket story and cartoon studio PWA for one user. Offline
first, runs on a shared Android phone, held sideways. No backend, no accounts,
no server calls. A pose model runs **on the phone** (see "The drawing AI") to fit
a skeleton to every drawing; `pdf-lib` and ONNX Runtime Web are lazy loaded.

## Commands

```bash
npm run dev          # Vite dev server on 127.0.0.1:5173
npm run build        # tsc --noEmit && vite build  (must be green before finishing)
npm test             # vitest run
npm run test:e2e     # playwright test (msedge, port 4175)
npm run smoke        # checks the built bundle is served
npm run deploy       # build, then upload dist to Cloudflare Pages (mustacreates)
npm run verify       # build + test + smoke + e2e
```

Always run at least `npm run build` and `npm test` after a change. For UI work,
also run the affected e2e spec. `npm run verify` is the full gate.

## Structure

- `src/App.tsx` — hash routing (`#/` = the drawing table, `#/stories`, `#/cast`,
  `#/story/:id`, `#/read/:id`, `#/animate`, `#/animate/:id`, `#/cartoons`,
  `#/cartoon/:id`), global state,
  autosave, backup import.
- `src/db.ts` — IndexedDB **v3**, four stores: `projects`, `characters`,
  `cartoons`, and the legacy `scenes` (kept and migrated, never dropped).
- `src/types.ts` — `Character`, `StoryPage`, `Project`. `Character.rig` and
  `Character.pose` are optional and may be `null`.
- `src/lib/cartoon.ts` — the cartoon model: a cartoon is a list of shots, each
  with a background, actors, lines and a hold time. Crowd placement, bubble
  helpers, timing, tolerant reading and the legacy-scene conversion. See
  `docs/cartoons.md`.
- `src/lib/scene.ts` — the legacy `Scene` type and `BACKGROUNDS`, kept for the
  migration and the background picker.
- `src/components/` — `CharacterSheet`, `SketchPad`, `AnimStage`,
  `CartoonStage` (the interactive crowd stage), `ShotStrip` (filmstrip),
  `SettingsSheet`, plus `stage.ts` (shared canvas renderer used by the animator,
  pose saving and cartoon actors), `cartoonRender.ts` (the one shot renderer used
  by the editor, filmstrip, gallery and player), `actorAssets.ts` (per-character
  layouts) and `pagePicture.ts` (renders story pages as shareable PNGs).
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
  adds cartoons (`cartoons`). Reading must stay tolerant of version 1 and 2
  files, which carry `scenes` instead.

## The drawing table (front door)

`#/` is a landscape page (`src/screens/Whiteboard.tsx`, 1280×800 internal), not a
menu. She dumps everything on one sheet, taps **Cut it up**, and
`src/lib/whiteboard.ts` (pure: connected components, gap closing, waist split,
shape rules) returns separate parts. Kinds are shape guesses she overrules with one
tap; nothing is ever lost. `src/lib/cutout.ts` crops each part to a transparent
sticker, fitting a rig only when it looks like a person. Keeping them writes a
`Character`, `Prop` or `Backdrop` in one pass (`keepDrawing` in `App.tsx`). An
**animal is a character** (`Character.kind: 'animal'`), not a prop: it keeps the
skeleton the AI found, so a dog can walk and dance. A thing is a prop. If any
part cannot be cropped or saved, `keepParts` counts it, keeps the rest, and stays
on the review cards so one tap retries; the button never sticks on "Keeping…".
The page is kept in `sessionStorage` under `mustacreates-page`, so leaving loses
nothing. `#/stories` is the Shelf in its stories mode; editors and the reader go
back there, not to the table.

## Cartoon studio

A cartoon is a `Cartoon` from `src/lib/cartoon.ts`: a title and a list of **shots**.
A shot is a background, its actors, its lines and a hold time. See
`docs/cartoons.md` for the model and `docs/next-steps.md` for what is still open.

Crowd placement is geometric, so change it with numbers, not by eye:

- Rows (`CROWD_ROWS`) stay about 0.19 apart and each row back is drawn `ROW_SHRINK`
  smaller. The test to keep is that a back actor's **eyes** clear the front row's head
  top — a chin tucked behind someone in front is what a real crowd looks like.
- `minActorY(scale)` / `clampDropSpot(x, y, scale)` keep a drop's head on stage. The
  old constant `y ≥ 0.2` ignored scale and cut big characters' heads off. Anything
  that positions an actor (`addActor`, `moveActor`, `readCartoon`, the drop handlers)
  goes through them.
- `MAX_SCALE` is 1: a `0.94 * scale` box cannot stand in frame much above 1.06.
- `moveActor` re-seats an actor only when the *scale* changes, so a deliberate upward
  drag stays where she put it.

- One renderer (`src/components/cartoonRender.ts`) paints the editor stage, the
  filmstrip, the gallery and the player. Never add a second thumbnail path.
- Bubble layout is pure (`layoutBubbles`) so overlap and overflow are unit tested
  on numbers, not screenshots.
- The stage is the editor: drag in from the cast tray, tap a character for the
  Talk / Size / Turn / Bye ring. `CartoonStage` handles hit-testing, drag, pinch
  and the landing ghost.
- A crowd fills in rows (`nextSpot`) and shrinks as it grows (`crowdScale`). There
  is no cap on how many characters a shot holds.
- A gallery card's `⋯` menu (`Cartoons.tsx`) deletes through `App.removeCartoon`, so
  the deferred delete and its Undo toast stay the only delete path. Never
  `window.confirm`.
- `moveActorToShot` moves a character between shots from the filmstrip's cast dots.
- Undo is per cartoon, in memory, 40 snapshots, coalesced over 600 ms. A reload
  starts fresh.
- Dropping a character must **not** create an empty bubble. That was tried and
  removed: it left a blank card per arrival.

## Testing notes

- Unit tests run in Node (`vitest.config.ts` sets `environment: 'node'`).
  `fake-indexeddb` is imported directly by `tests/db.test.ts`.
- E2E uses Playwright's bundled Chromium (`browserName: 'chromium'`), `workers: 1`,
  `reuseExistingServer: true`, port 4175. All 41 specs run. `npm run
  test:e2e:browser` installs the browser after a fresh clone; on a bare Linux box it
  also needs the usual Chromium system libraries (`libatk`, `libgbm`, `libnss3`, …).
- Specs drive the real markup, so keep locators honest: `Shot 2` also matches "More
  for shot 2" unless `exact: true`; the bubble editor is labelled `Words for <name>`;
  the sketch picker auto-fills a name, so wait for it before typing your own; the
  reader's arrow keys only work once `.reader` is visible.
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
- IndexedDB is version 3 (adds `cartoons`); backups are version 3 and must still
  read version 1 and 2 files.
- Every `kind: 'whole'` motion must return `angles: {}`. That is what lets a
  cape, crown or puddle animate without a skeleton.
- `fitRig` must return `null` for anything that is not a body (wider than tall,
  or a head as wide as the chest). A wrong guess is worse than no skeleton.
- Every control a child taps repeatedly is at least 44 x 44 px. Measured at
  390 x 844, the drawing table had 20 of 22 under that; the fingertip pass in
  `styles.css` fixes the inks, pen sizes, header buttons and board review cards.
- `makeZip` writes the central-directory **size of the entries only**; the 22-byte
  end record adds itself. Python `zipfile` and Windows Explorer reject an archive
  where the size already counts the record, so `tests/zip.test.ts` checks
  `offset + size === endRecordOffset`.
- `shotName(name, index)` falls back to `Scene <n>` when it is given a place in the
  sequence, so card one never reads "New scene" beside "Scene 2". `addShot` names a
  scene for the slot it lands in, not for the list length.
- The reader's progress reads **Cover**, `1 / 2`, **The end** — never `1 / 4` on the
  cover. `tests/e2e/reading.spec.ts` asserts those words.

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

- **Cartoon movie** (Share in the player, `src/components/cartoonMovie.ts`): the
  same `renderCartoonFrame` at 1080x1080, captured from a canvas with
  `MediaRecorder` and handed to the share sheet. MP4 is asked for first; WebM is the
  fallback when the browser cannot record MP4. When no video can be recorded at all
  it saves one tall PNG with every shot. `src/lib/movie.ts` is pure and also turns
  story pages into shots, which is what the story editor's "Movie" button uses, so
  the flow is draw -> pages -> film.

Text fitting is the pure `fitText`/`wrapText` in `src/lib/wrap.ts`, so wrapping is
unit tested without a DOM. Video must always keep a picture fallback: MediaRecorder
H.264 capture is unreliable on mid-range Android.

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

## Data model notes

- `Character.pose` is an optional PNG of a frozen animation frame. Stories, the
  cast grid and the PDF show it instead of `sprite` via `pictureUrl()`.
  Backups carry it as a data URL alongside `sprite`.
- Character details (age, powers, fear, notes) are optional and collapsed behind
  "More about her" in `CharacterSheet`. A blank name gets a friendly name from
  `NAME_DECK`, never "Unnamed".
- Replacing a character's drawing drops its `rig` and `pose` on save: old bones on
  a new picture bend limbs that are not there. The Animator then fits a fresh
  skeleton.

## Her world

- The bottom tab is **Her world** (`#/world`), with People / Things / Places. `#/cast`
  still works and is still the character sheet route, so old links and specs keep
  working. E2E specs navigate with `page.goto('/#/cast')`, not a tab click.
- A **thing** (a prop) is an `Actor` with `kind: 'prop'`. That means it sorts by `y`
  like a person, but the renderer paints it with `poseAt('idle', 0)` and no bones,
  and its ring has only Size and Bye. Never give a prop Talk/Turn.
- A **place** is `Shot.backdropId`, which wins over the named `background`. Deleting
  it goes through `clearBackdrop`, so the scene falls back to its real named
  background rather than a blank stage.
- Drawn places are centre-cropped to a square at 1024 px (`squarePicture` in
  `BackdropSheet`) — a backdrop fills the stage, so it must not be stretched.
- `pruneActor` removes one character or prop from every shot and silences lines
  they spoke. Deleting a prop and deleting a character both use it.
- IndexedDB is **v4**, adding `props` and `backdrops`. Stores are only ever added,
  never dropped.

## One purpose: make a cartoon

The app makes cartoons. Everything else is a preliminary, and must never stand in
front of a first cartoon.

- `/` is `Shelf`: one big **Make a cartoon** button, a strip of her cartoons, and a
  quieter "Also yours" row (drawings, new story). No numbered steps, no tab bar.
- `createCartoon` is the whole setup: if there is no cast it paints Pip and Mika
  (`src/lib/starter.ts`), saves them, and drops them into the `dance` starter. One
  tap from a brand-new studio to a playing cartoon. Do not add a "draw someone
  first" gate in front of it again — that was the wall this replaced.
- `makeFriend` draws the friends to `DEFAULT_RIG`'s proportions, so their saved rig
  is a real fit and no shape-guessing has to run before they move.
- Stories remain reachable (the **New story** button, `#/story/:id`, `#/read/:id`)
  but they are secondary; do not promote them back into the main flow.
- `#/things` is `World`, one scrolling page: People / Things / Places / Moves /
  Kept scenes. `#/cast` and `#/world` redirect there. Specs navigate by route and
  scope card selectors with `.things-group` + `has: #things-people`.

## A drawing is paper, not rubber

The main lesson from the smearing bug: never bend a flat hand-drawn sticker. It has
no skin to stretch, so any mesh deformation shows up as smeared pixels. Do cut-out
animation instead — how paper cartoons were actually made.

- `buildMesh(rig, cols, rows, mask)` builds a grid, but keeps a triangle only when
  its own outline covers inked pixels (grown a few pixels first). Blank paper is not
  part of the cut-out; skinned blank paper was the original smear.
- **`paperCells`** is the renderer's model: each kept grid cell is assigned to the
  single strongest bone and moved rigidly by it. A piece can never change shape, so
  smearing is impossible by construction, not by clamping. Do not reintroduce linear
  blend skinning (`skinMesh` and the stretch clamps are gone on purpose).
- Pieces are painted back to front (`BONE_ORDER_STAGE`) and grown by `PAPER_OVERLAP`
  so the two sides of a joint overlap instead of opening a gap.
- `BONE_LIMITS` still caps joint angles for motions, so a limb never swings past what
  paper can do. Her own rig dragging is not limited.
- `makeLayout(bitmap, rig, mask)` and the actor cache both pass the sprite mask, so
  bones and pieces agree on what is ink.

## Moves and kept scenes

- A **move** (`src/lib/motions.ts`) is a named run of built-in motions plus a speed.
  It is instructions, not a recording: no frames are stored. `resolveActorMotion` is
  the single place that decides what an actor is doing at a time — use it rather than
  reading `actor.motion` directly, or moves will be ignored.
- An actor holds both `motion` and `moveId`. They stay separate so switching back to a
  plain motion keeps the old one. Use `setActorMotion`, not `moveActor`, to change
  either: a patch merge cannot delete a field.
- Deleting a move calls `detachMove`, which leaves the actor's plain motion in place.
  A move must never leave a character frozen.
- A **kept scene** (`SavedScene`) is the drawable part of a shot: place, cast, moves
  and words, holding character ids rather than drawings. `sceneFromShot` re-ids the
  actors *and* relinks line speakers; `applyScene` does the same when dropping it in.
- Both live in Her world's Moves and Scenes tabs. The editor links to them, so keep
  `#/world?tab=moves` working.

## Landscape first

Every screen is made for a phone held sideways (about 844 x 390), not a tall
phone. The manifest asks for `"orientation": "landscape"`, and a single block at
the end of `styles.css` (`orientation: landscape` and `max-height: 620px`) makes
the shell `height: 100dvh` with the page scrolling inside `.content`. Measured at
844 x 390, these fit with no page scroll: the drawing table, the story shelf, the
cartoon shelf, the reader, the player, the story editor, the cartoon editor and
the animator. The editors keep the page itself still: the story editor runs its
pages across in a row (`Editor.tsx` wraps them in `.pages-row`), and the cartoon
editor and the animator put the stage on the left and scroll only their own tools
column (`.editor-body` / `.editor-main` / `.editor-side`, `.anim-body` /
`.anim-main` / `.anim-side`). Keep those wrappers; without them the tools stack
under the stage and the page scrolls again.

- Do not put `.content` back under `margin: 0 auto` without a width: as a column
  flex item, auto side margins shrink it to its content (it became 418 px wide
  on an 844 px screen).
- `.app.in-editor` carries a 96 px bottom padding for the fixed editor bar.
  Sideways that padding must move to `.content`, or the editor has 230 px of
  height left.

## The drawing AI

- `assets/models/drawn-humanoid-pose.onnx` is a 17-keypoint COCO pose model,
  input `[1, 3, 256, 192]`, output `heatmaps [1, 17, 64, 48]`. It is ignored by Git
  (63 MB); `public/ort` (the ONNX Runtime wasm) is copied from `node_modules` by
  `scripts/copy-ort.mjs`, which runs before `dev` and `build`.
- Cloudflare Pages refuses any single file over 25 MiB, so
  `scripts/stage-model.mjs` (also run by `predev`/`prebuild`) splits the model into
  ~20 MB parts plus `public/models/manifest.json`. `poseModel.ts` fetches the parts
  in order and joins them before inference, and `npm run smoke` asserts every part
  is served and under the cap. Never put the whole .onnx back in `public/`.
- The service worker must not cache `/models/`: the AI already keeps the joined
  model in Cache Storage `mustacreates-ai-v1`, so caching the parts as well would
  double the 63 MB on the phone.
- The CI build downloads the model from the `model-v1` release asset, so a
  deployment made from a clean clone still carries the AI.
- `src/lib/poseModel.ts` downloads the model once with a `ReadableStream`, writes
  each 10% step to the console as `[AI] model 40% — 24.8 MB of 62.6 MB`, keeps the
  file in Cache Storage `mustacreates-ai-v1`, and reuses one session. `loadPoseModel`
  must stay lazy: the main bundle must not carry ONNX Runtime.
- `src/lib/pose.ts` is the pure half (`readPeaks`, `keypointsToRig`); keep it DOM
  free so `tests/pose.test.ts` runs in Node.
- **The rig follows the joints the AI found; it must not force a standing person.**
  There is no "head above hips" rule, and no arm is dropped by the side. A missing
  shoulder or hip is mirrored across the body's own axis (head to hip), and a
  missing hand or foot continues the limb in the direction the AI did find. Do not
  snap these to `DEFAULT_RIG` — a figure in the air, sitting or lying must keep the
  pose it was drawn in. `tests/pose.test.ts` covers an upside-down figure, arms in
  the air, a hidden shoulder and a missing hand.
- **Every cut-out goes through the AI** (`cutOut` in `src/lib/cutout.ts`), and the
  AI skeleton wins over `fitRig`. A drawing with no body returns `null`, logs
  "no person here", and keeps the shape guess. Never make the AI a hard gate: a
  phone that cannot load it must still keep drawings.
- `aiUsable()` is false under `navigator.webdriver`, so e2e tests never download
  the model. Do not remove that guard.

## Do not

- Do not add a backend, auth, a database server, or AI calls over the network.
  The pose model runs on the phone; nothing leaves it.
- Do not commit secrets or API keys; none are needed for this app.
- Do not weaken tests or add lint/type suppressions to make checks pass.
- Do not deploy or publish without the user asking.
- Do not use `window.alert`/`confirm` for anything a child has to dismiss; say it
  beside the control instead (see the "Keep this scene" hint).
