# Cartoon studio v2 — architecture plan

Status: **delivered**. This document was the design we built against; M1 and M2
(model, storage, renderer, stage-first editor, shots, filmstrip, player) are in the
app, and the crowd/conversation work went further than planned. It is kept as the
design record — for what is still open, see [`next-steps.md`](next-steps.md).

The sections below are the original plan, in the present tense of when it was
written.

## 1. Why the old studio was only a proof of concept

> **Historical note.** This section describes the studio *before* this plan was
> built. It is kept because the reasoning is why the model changed. Every item in
> the table below has since been addressed except sharing — see
> [`next-steps.md`](next-steps.md).

The pieces were honest and tested, but the model was too small for what a
10-year-old actually wants: *to make a cartoon and show someone.*

| # | Limit | Evidence |
| --- | --- | --- |
| 1 | **One shot only.** A scene has one background, one bubble, one fixed pose per actor. There is no way to tell a sequence ("she walks in, then jumps, then talks"). | `Scene` has `words: string`, `speakerId`, no list of anything time-based (`src/lib/scene.ts`) |
| 2 | **Nothing to share.** Stories export a PDF and page PNGs. Cartoons export nothing, so the studio is a dead end. | `CartoonEditor` has no export path; `onPublish`/`onPictures` only exist for `Project` |
| 3 | **The panel is an adult toolkit.** Motion names in a flat row, a size slider, a "Turn" button. The stage is a preview you happen to drag on, not the editor. | `CartoonEditor.tsx` actor panel |
| 4 | **The bubble is DOM, not stage.** It cannot be dragged, moved in an export, or included in a thumbnail. | `.cartoon-bubble` absolute-positioned over the canvas |
| 5 | **Hit-testing is a guessed rectangle.** `scale * 0.34` wide and `scale * 0.94` tall, unrelated to the drawing's real bounds, so overlapping actors select wrongly. | `SceneStage.tsx` → `actorAt` |
| 6 | **Saved rigs are ignored.** Every actor asset is built with `rig: null`, which re-fits bones in memory and throws away the skeleton she corrected by hand. | `SceneStage` calls `assets.asset(character, null)` |
| 7 | **`hasBones` is frozen at add time.** If a character gains bones later, existing actors keep moving as one piece forever. | `addActor(scene, id, hasBones, id)` stores a boolean |
| 8 | **No undo.** Only delete has Undo (in `App.tsx`). Dragging the wrong actor off stage is unrecoverable. | no history in the editor |
| 9 | **Nothing is timed.** All motions share one clock, so "walk, then stop and talk" is impossible. | single `clock.current` in `SceneStage` |
| 10 | **No camera or frame.** Square stage, six flat gradient backgrounds, no props or foreground. Fine for a test, thin for a story. | `BACKGROUNDS` |
| 11 | **The renderer pays full price for everyone.** Each actor is skinned at 216 triangles every frame through a full-size scratch square, even when idle and far away. | `paintActor` + `paintPose` |
| 12 | **Only one e2e test, driven by raw coordinates.** It breaks when layout moves and cannot describe the new flows. | `tests/e2e/cartoons.spec.ts` |

## 2. The idea: a cartoon is a little film

The mental model must fit in one sentence:

> **A cartoon is a few shots in a row. In each shot, your characters stand
> somewhere, do something, and one of them says something.**

That maps onto a child's experience of making a flip book or a stop-motion film,
and it gives every feature a home:

- **Shot** — one background, a few actors, one line of dialogue, a duration.
- **Cartoon** — an ordered list of shots plus a title.
- **Play** — shots run one after another.
- **Share** — the whole cartoon becomes one video or one comic strip.

It also stays small: a shot is still ids, fractions and motion names, so a whole
cartoon is a few kilobytes of JSON.

## 3. Data model (v3)

```ts
// src/lib/cartoon.ts  — pure, no DOM, unit tested in Node

export type Actor = {
  id: string
  characterId: string
  x: number          // centre, 0..1 of stage width
  y: number          // feet, 0..1 of stage height
  scale: number      // 0.22 .. 1.15
  facing: 1 | -1
  motion: MotionName
  /** Optional per-actor speed multiplier, default 1. */
  speed?: number
}

export type Line = {
  id: string
  /** null = narrator box. */
  speakerId: string | null
  text: string
}

export type Shot = {
  id: string
  background: BackgroundName
  actors: Actor[]
  /** One line per shot in v3. A list now, so multiple lines later is not a migration. */
  lines: Line[]
  /** How long the shot holds before the next one. 2400 ms default. */
  holdMs: number
  createdAt: number
  updatedAt: number
}

export type Cartoon = {
  id: string
  title: string
  shots: Shot[]        // never empty in the editor; 1+ enforced by helpers
  createdAt: number
  updatedAt: number
}

export type StudioDoc =
  | { kind: 'story'; project: Project }
  | { kind: 'cartoon'; cartoon: Cartoon }
```

Why `lines` is an array with one entry: it costs one id, keeps the renderer
simple now, and means "second line" is a UI change, not a storage migration.

Why `holdMs` per shot: a quiet establishing shot can last two seconds, a punchline
four. A single global tempo is the wrong default for a kid's timing.

`Scene` and the old helpers are **kept only as a migration shim**
(`readLegacyScene`), not as a live model.

## 4. Storage and migration

IndexedDB `mustacreates` goes to **version 3**:

- `projects`, `characters` — untouched.
- `scenes` — left in place, never written again. Deleting it in an upgrade is a
  destructive change on someone's work; it is cheap to keep and we can drop it in
  a later version once backups exist.
- `cartoons` — new store, keyed by `id`.

In `onupgradeneeded` for v3, inside the same version-change transaction, a cursor
over `scenes` converts each record with `legacySceneToCartoon()` and writes it to
`cartoons`. Conversion is idempotent: the cartoon keeps the scene's `id`, so a
partial/failed upgrade cannot produce duplicates.

`readCartoon(value: unknown)` is tolerant in the same style as `readScene`: bad
shots are skipped, a cartoon with no readable shots becomes one empty shot, and a
bad record never breaks the gallery.

**Backup goes to version 3** carrying `cartoons`. Reading keeps all three
versions:

| File version | What happens on restore |
| --- | --- |
| 1 | projects + characters, no cartoons |
| 2 | `scenes` are converted to one-shot cartoons |
| 3 | `cartoons` read directly |

## 5. One renderer, three consumers

Today the editor previews, and nothing else can. Instead:

```
src/components/cartoonRender.ts   (canvas, no React)
  renderShot(ctx, layouts, shot, timeMs, options)
  renderFrame(ctx, layouts, cartoon, timeMs)      // finds the active shot
  cartoonDurationMs(cartoon)

consumers:
  CartoonStage  (editor, interactive)   ─┐
  filmstrip thumbnails (offscreen)      ─┼─ same pixels, so WYSIWYG
  video/last-frame export               ─┘
```

Rules:

- **Fractions, not pixels.** Every position and size is a fraction of the frame,
  so the same code renders a 320 px thumbnail and a 1080 px video.
- **Backdrop is painted, not CSS.** `paintBackground(ctx, name, frame)` draws the
  gradient (and later a ground line, sun, clouds) so exports include it. CSS
  behind a transparent canvas is exactly why the stage and the export would drift.
- **Bubbles are painted on canvas.** `wrapText`/`fitText` from `src/lib/wrap.ts`
  already do the layout maths and are tested in Node. A bubble is drawn with a
  round rect, a tail pointing at the speaker, and text fitted to a max box.
- **Actor bounds are real.** Each layout exposes its on-stage rect
  (`box` scaled and positioned), so hit-testing and selection outlines use the
  drawing's actual extent. Front-most wins by `y`, then by insertion index.
- **Saved rigs are honoured.** `ActorAssets.asset(character)` uses
  `character.rig` first, fits only when there is none, and reads `hasBones` from
  the asset on every frame instead of storing it on the actor. This removes limits
  6 and 7 without a migration.
- **Frame cache.** Bone motions are the only expensive case. The stage keeps one
  scratch canvas per actor and repaints the skinning at 15 Hz, quantising the
  phase; whole-image motions apply cheap transforms every frame. Scene mesh drops
  to 7 x 9 (132 triangles). Render loop capped at 30 fps. Budget: 4 actors,
  1080 x 1080 offscreen, < 8 ms per frame on the target phone.

## 6. Editor UX for a 10-year-old

Principle: **the stage is the editor; every control is a picture plus a word; no
word a child would not use.**

```
┌───────────────────────────────┐
│  ‹  My cartoon        ▶ Play   │
│ ┌───────────────────────────┐ │
│ │                           │ │
│ │      (stage, 1:1)         │ │
│ │        ╭───────╮          │ │
│ │        │ Hi!   │          │ │
│ │        ╰───┬───╯          │ │
│ │          🧍  ← selected    │ │
│ │   ○ say   ○ size          │ │
│ │        ○ turn  ○ bye      │ │
│ └───────────────────────────┘ │
│  [ + Add someone ]            │
│  [ Scene ][ Say ][ New shot ] │
│  ▣ ▣ ▢ ＋   ← shot filmstrip  │
└───────────────────────────────┘
```

- **Tap an actor** → a small ring of four round buttons: **Say** (makes them the
  speaker), **Size** (drag up/down, or pinch on the actor), **Turn** (flip),
  **Bye** (off stage). Big targets, icons, one word each.
- **Drag** moves; **pinch** resizes. Drag never opens the ring.
- **Dock**, three big buttons: **Scene** (background picker as picture tiles),
  **Say** (opens the line editor with speaker chips), **New shot**.
- **Filmstrip** below: square thumbnails rendered by the same renderer, tap to
  jump, `＋` to add a copy of the current shot (the usual way a sequence grows),
  long-press for Duplicate / Delete / Move left / Move right.
- **Play** toggles whole-cartoon playback on the same stage.
- **Undo** — every document change pushes to a bounded history (40 entries,
  600 ms coalescing for drags). Visible Undo button plus `Ctrl/Cmd+Z`.
- **Saved ✓** indicator, because autosave is invisible otherwise.
- **Wording map**: motion → "What they do" (Stand, Walk, Jump, Dance, Wave);
  `speakerId` → "Who says it"; `hasBones` never appears; "Delete" → "Throw away?"
  with the actual cartoon name in the toast and Undo.

Galley (desktop) layout is a two-column grid: stage left, dock and filmstrip
right. Same components, CSS only.

## 7. Playback

New route `#/watch/:id`, full screen, no tab bar:

- Black surround, stage fitted, tap to pause, big replay at the end.
- Runs `renderFrame` against a wall clock; shot changes hard-cut in v2 (a
  cross-fade is a later option, and would need two offscreen frames).
- Shows the line for its shot, then advances after `holdMs`.
- Reuses the "Read to me" idea only if we add audio later; not in v2.

## 8. Sharing (the reason the studio exists)

`src/components/cartoonVideo.ts`:

1. Render frames offscreen at 1080 x 1080, 30 fps, using a **deterministic clock**
   (`frame / 30 * 1000`) so the export does not depend on how fast the phone is.
2. `canvas.captureStream(30)` + `MediaRecorder` with
   `video/webm;codecs=vp9` (fallback `vp8`, then default).
3. Stop at `cartoonDurationMs`, hand the blob to the existing
   `shareOrDownload` (share sheet → WhatsApp, Drive, gallery).
4. Show a determinate progress bar, because a 20 s cartoon takes real seconds to
   encode and a frozen screen looks broken.

Fallback when `MediaRecorder` is missing or produces nothing:
`exportComicStrip()` — one tall PNG with every shot as a panel, plus a title and
the "Made in MustaCreates" credit, using `fitText`. This is also the nicer thing
to print, so it ships regardless.

Filename: `slugify(title)-cartoon.webm`.

## 9. File plan

| File | Change |
| --- | --- |
| `src/lib/cartoon.ts` | **new** — Cartoon/Shot/Line types, helpers, `legacySceneToCartoon`, `readCartoon`, duration |
| `src/lib/cartoon.test` → `tests/cartoon.test.ts` | **new** — model, migration, tolerant reading, durations |
| `src/lib/scene.ts` | keep `Scene`, `readScene`, backgrounds, motions; mark as legacy shim |
| `src/db.ts` | v3, `cartoons` store, scene → cartoon migration, load/save/delete cartoon |
| `src/lib/backup.ts` | v3 with `cartoons`, reads v1/v2/3 |
| `src/lib/rig.ts` | no change expected |
| `src/components/cartoonRender.ts` | **new** — backdrop, actors, bubbles, frames |
| `src/components/stage.ts` | use real bounds in `paintActor`; expose actor rect |
| `src/components/actorAssets.ts` | honour saved rigs, expose `hasBones` per frame |
| `src/components/CartoonStage.tsx` | **new** — replaces `SceneStage`; drag, pinch, selection outline, DPR |
| `src/components/ShotStrip.tsx` | **new** — thumbnails, add/copy/reorder/delete |
| `src/components/cartoonVideo.ts` | **new** — webm export + comic strip |
| `src/screens/CartoonEditor.tsx` | **rewrite** — stage-first, ring, dock, undo |
| `src/screens/Watch.tsx` | **new** — full-screen playback |
| `src/screens/Cartoons.tsx` | gallery cards from shot 1, duration, "Play" affordance |
| `src/App.tsx` | cartoon state, undo, new routes, watch, export wiring |
| `src/styles.css` | new blocks; old `.cartoon-*` rules replaced, not appended |
| `tests/e2e/cartoons.spec.ts` | rewritten around roles and text, not raw coordinates |
| `tests/e2e/watch.spec.ts` | **new** — plays a two-shot cartoon through |
| `docs/cartoons.md` | rewritten from this plan once built |

## 10. Milestones

| Milestone | Deliverable | Done when |
| --- | --- | --- |
| **M1 — A stage that feels right** | Model + storage + renderer + stage-first editor, still one shot; saved rigs honoured; undo; on-canvas bubble | New cartoon → add actor → drag, pinch, say, turn, undo → reload → still there. Unit tests green, e2e cartoon spec rewritten |
| **M2 — A film, not a picture** | Multiple shots, filmstrip, durations, `#/watch/:id` playback | Two shots play in order; `＋` copies a shot; reorder and delete work; watch page plays end-to-end |
| **M3 — Show someone** | WebM export + comic strip fallback + gallery thumbnails | "Send my cartoon" produces a playable webm on Android Chrome; strip PNG opens in the gallery; both carry the credit |
| **M4 — Make it richer** | Props (sun, tree, cloud, ground), a second line per shot, voice-over, transitions | Only if M1–M3 still feel light in use |

M1 is the milestone to judge the design by: if dragging and talking on the stage
does not feel obvious to her, the rest is decoration.

## 11. Decisions taken

- **Square stage (1080 x 1080).** Reuses all existing fraction maths, cards are
  already square, and square video works in WhatsApp. Vertical is a later
  resolution change, not a rewrite, because everything is fractional.
- **One line per shot.** Stored as a list so a second line is additive.
- **No audio in v2.** Recording a voice is the obvious next want, but
  `MediaRecorder` + canvas capture + audio mixing is a separate risk area. Kept in
  M4.
- **No cloud, no accounts.** Unchanged.
- **Old `scenes` store kept.** Non-destructive migration; drop it in a later
  version.

## 12. Risks

| Risk | Mitigation |
| --- | --- |
| IndexedDB upgrade leaves a user mid-migration | Conversion is inside the version-change transaction and idempotent; old store untouched; a failed record is skipped |
| `MediaRecorder`/webm unsupported (Safari, older WebViews) | Comic-strip PNG always available; detect before offering the video button |
| Export takes too long on a low-end phone | 1080x1080 @ 30 fps, 8 s default cartoon, progress bar, and a 640 px "small video" fallback if encode time is over ~20 s |
| Skinning cost with 4+ actors | 7x9 scene mesh, 15 Hz phase cache, 30 fps cap, per-actor scratch canvases |
| E2E brittleness | Assert by role, label and text; expose stage state as `data-*` on the canvas (`data-shots`, `data-selected`) for checks |
| Scope creep from "can it also…" | M4 is explicitly the bucket; M1–M3 stay shippable |
