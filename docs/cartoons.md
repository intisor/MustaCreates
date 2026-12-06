# Cartoons

A cartoon is a **list of shots**. Each shot has a background, the characters standing
on it, the lines spoken in it, and how long it stays on screen. Shots run in order,
which is what turns a picture into a little film.

```ts
type Cartoon = { id, title, shots: Shot[], createdAt, updatedAt }
type Shot = {
  id: string
  background: BackgroundName
  actors: Actor[]   // { id, characterId, x, y, scale, facing, motion }
  lines: Line[]     // { id, speakerId, text }
  holdMs: number
}
```

Everything is fractions of the square stage (0..1), and no shot stores a picture —
the drawings stay on the character. A cartoon is a few kilobytes, so it backs up in
milliseconds.

## The model (`src/lib/cartoon.ts`)

Pure maths, no DOM, unit tested in `tests/cartoon.test.ts`.

**Placement.** `nextSpot(actors)` fills the stage like a group photo: five in the
front row, five behind, then two more rows, and past that the same spots are reused
with a small sideways nudge so nobody lands exactly on top of somebody.
`crowdScale(n)` shrinks each arrival (0.52 down to a floor of 0.24), because a dozen
characters at full size would be a pile of heads. `addActor` accepts an optional
`at {x, y, scale}` so a character can be dropped under the finger; without it she
takes the next free spot.

**Movement.** `moveActor` clamps position and scale, so a drag can never park
somebody half off the stage. `moveActorToShot` carries her to another shot and gives
her a free spot there; her bubble in the old shot becomes a narrator line rather than
pointing at nobody. `setAllMotions` is the "Everyone dance" button.

**Lines.** A shot holds many. `speakingLines(shot)` returns only those with words —
an abandoned empty bubble is never drawn. `addLine`, `updateLine` and `removeLine`
edit one bubble at a time; a line with neither words nor a speaker is dropped
automatically.

**Timing.** `shotDuration` / `cartoonDuration` add up `holdMs` (clamped 600 ms to
12 s), and `shotAtTime` maps a clock to the shot that should be showing.

**Reading.** `readCartoon` is deliberately tolerant: a phone can be killed mid-write,
and one malformed record must not empty the gallery. `legacySceneToCartoon` turns an
old single-scene cartoon into a one-shot cartoon, keeping its id so migrating twice
cannot duplicate it.

## Rendering (`src/components/cartoonRender.ts`)

One renderer serves the editor stage, the filmstrip thumbnails, the gallery cards and
the player. That is the point: four views that paint differently would drift.

- `renderShot(ctx, size, shot, lookup, …)` paints one shot at one moment.
- `renderCartoonFrame(ctx, size, cartoon, …)` picks the right shot for the clock.
- `paintBubbles` lays out every bubble: the first sits above its speaker, and each
  later one steps upwards until it finds clear space, so a four-way conversation
  stays readable instead of becoming a stack of white rectangles.
- `layoutBubbles` is the same maths **without a canvas** — it takes a measuring
  function — so "no two bubbles overlap" and "nothing runs off the page" are unit
  tests (`tests/bubbles.test.ts`), not eyeballing.
- A narrator bubble (no speaker) is dashed and sits at the top of the frame.

Actors are painted back to front by `y`, through the same `paintActor` skinning code
as the solo animator, so the stage matches the animator exactly.

## The stage (`src/components/CartoonStage.tsx`)

A device-pixel-ratio-aware canvas with real hit-testing (`actorHit` in `stage.ts`
tests the drawing, not a guessed box), drag with the grab offset preserved, pinch to
resize, a selection ring, and a dashed "landing ghost" while a character is being
dragged in from the tray.

## The screens

| Route | Screen | What it does |
| --- | --- | --- |
| `#/cartoons` | `Cartoons.tsx` | Gallery; every card painted by the real renderer |
| `#/cartoon/:id` | `CartoonEditor.tsx` | The stage-first editor |
| `#/watch/:id` | `Watch.tsx` | Full-screen player: pause, replay, shot dots |

### The editor

The stage *is* the editor. Everything else is one row of big buttons underneath:

- **Cast tray** — drag a character onto the stage, or tap her to drop her in. Tap is
  the touch fallback, because HTML5 drag does not fire on touch.
- **Ring** — tap a character and get Talk / Size / Turn / Bye around her.
- **Bubbles** — one card per line, with a speaker picker (each actor plus Narrator).
  Dropping a character deliberately does **not** create an empty bubble; six arrivals
  used to leave six blank boxes in the list.
- **Filmstrip** — real thumbnails, copy / reorder / delete, and little cast dots that
  can be dragged from one shot to another to move someone.
- **Crowd toolbar** — New shot, Everyone dance, and the per-shot hold slider.

## Saving

Cartoons save 350 ms after a change, like stories, and flush on `pagehide`.
**Undo is per cartoon**: full snapshots, bounded to 40, coalesced so a drag is one
step rather than every pixel. The history is in memory only, so a reload starts a
fresh history.

Deleting a cartoon is deferred for six seconds with a real Undo. Deleting a character
prunes her from every shot with `pruneCartoon`, in both the live state and storage,
and Undo restores the cartoons too.

## Storage and backup

IndexedDB is **version 3**: `projects`, `characters`, and `cartoons`, plus the old
`scenes` store, which is kept and never dropped. On upgrade every v2 scene is copied
into `cartoons` inside the same transaction. `BACKUP_VERSION = 3` carries `cartoons`
and still reads v1 files (projects + characters) and v2 files (scenes become
one-shot cartoons).

## Legacy

`src/lib/scene.ts` and the old `Scene` type still exist for that migration and for
`BACKGROUNDS`. `SceneStage.tsx` is gone.
