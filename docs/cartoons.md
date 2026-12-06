# Cartoons

A cartoon is a **scene**: a background, a few actors on one stage, and a speech
bubble. Scenes are stored in IndexedDB and included in backups.

## The scene model (`src/lib/scene.ts`)

Deliberately tiny — ids, positions and motion names, never pictures:

- `Scene` — `id`, `title`, `actors`, `words`, `speakerId`, `background`,
  `createdAt`, `updatedAt`.
- `Actor` — `id`, `characterId`, `x`, `y`, `scale`, `motion`, `hasBones`,
  `facing`.
- `Background` — one of six CSS gradients (`paper`, `sky`, `night`, `grass`,
  `sea`, `space`), each with its own ink colour.

Positions and sizes are fractions of the stage (0..1), so a scene looks the same
on any screen. The drawing itself lives on the character, so a scene costs a few
hundred bytes.

Helpers: `addActor` (next free spot), `moveActor` (clamped position and size),
`removeActor` (clears a bubble from the removed speaker), `toggleSpeaker`,
`pruneScene` (drops actors whose character was deleted), `readScene` (tolerant
loading), `sceneTitle`, `sceneWords`.

## Rendering (`src/components/SceneStage.tsx`)

- One 640 px canvas; backgrounds come from CSS behind a transparent canvas.
- Every actor's drawing is laid out once (`ActorAssets`) and painted every frame
  through `paintActor` in `src/components/stage.ts` — the same skinning code as
  the solo animator.
- Actors are painted back-to-front by `y`, so a nearer actor overlaps a farther
  one.
- `useBones` is only on when the character has a saved rig **and** the actor's
  motion needs bones; otherwise the drawing moves as one piece.
- Pointer input: tap selects, drag moves (with the grab offset preserved), and
  dragging never also opens the bubble.

## The screens

- `src/screens/Cartoons.tsx` — the gallery. Each card previews the scene's own
  background and leading character; newest first.
- `src/screens/CartoonEditor.tsx` — the stage, the cast picker, actor panel
  (size, turn, motion, take off stage), the words with a speaker picker, and
  the background picker.

## Routes

- `#/cartoons` — gallery
- `#/cartoon/:id` — editor (the tab bar hides, like the story editor)

## Saving

`updateScene` in `App.tsx` saves 350 ms after a change, like stories, and flushes
on `pagehide`. Deleting a cartoon is deferred for six seconds with a real Undo.
Deleting a character prunes them from every scene.

## Backup

`BACKUP_VERSION = 2` carries `scenes` alongside projects and characters. Version
1 files still restore (they simply have no cartoons), and a damaged scene is
skipped instead of failing the whole restore.

## Tests

- `tests/scene.test.ts` — actor placement, clamping, speaker, pruning, reading.
- `tests/backup.test.ts` — cartoons round-trip, v1 tolerance, damaged scenes.
- `tests/e2e/cartoons.spec.ts` — builds a cartoon, drags an actor, pauses,
  reloads, checks the gallery, backup note and delete/undo.
