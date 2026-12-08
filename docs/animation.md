# Animation

The animation studio (`src/screens/Animator.tsx` + `src/components/AnimStage.tsx`)
gives a drawing a skeleton and makes it move with commands like walk, jump and
dance. Everything is hand-rolled — no animation library, no WebGL. Drawings that
have no skeleton still bob, float, sway, spin, shiver, pop and grow.

## Skeleton (`src/lib/rig.ts`)

- 14 joints in unit space (0..1 across the drawing): hips, chest, neck, head,
  shoulder/elbow/hand left and right, knee/foot left and right.
- 11 bones, each rotating around its `from` joint and carrying its children.
- `DEFAULT_RIG` is a humanoid placed over a typical drawing.
- `readRig` validates a saved rig and returns `null` for incomplete or NaN data,
  so a bad save falls back to `DEFAULT_RIG`.
- `solveRig(rig, pose)` applies bone angles via forward kinematics, then
  squash/flip/drift around the hips. With `restPose()` it returns the rig
  unchanged.

## Cut-out pieces

- `buildMesh(rig, columns, rows, mask)` builds a grid (default 9 x 11) of quads
  over the drawing, each vertex tied to its two nearest **connected** bones with
  inverse-distance weights that sum to 1. Triangles that cover no ink are dropped.
- `paperCells(mesh, rest, posed)` cuts that grid into stiff cells, assigns each to
  its strongest bone, and moves it rigidly. A piece never changes shape, so the
  drawing cannot smear — this is cut-out animation, not skinning.
- The renderer draws two textured triangles per piece using `clip` +
  `setTransform` + `drawImage`, parent-first, each grown by `PAPER_OVERLAP` so the
  two sides of a joint overlap instead of cracking open.

## Motions (`src/lib/motions.ts`)

- Two kinds, in one list:
  - `whole` — moves the drawing as one piece (bob, float, sway, spin, shiver,
    pop, grow). It returns `angles: {}`, so a crown, cape or cat can animate
    with no skeleton at all.
  - `bones` — bends the rig (idle, walk, run, jump, dance, wave).
- `motionsFor(hasBones)` decides what the animator offers; `SCENE_MOTIONS` in
  `scene.ts` is the shorter list a cartoon stage offers.
- Each is a formula over a phase `0..1` (looping), not a keyframe sheet, so it
  loops forever and works on any character.
- `poseAt(name, seconds)` returns a `Pose` fed straight into `solveRig`.
- `phase(seconds, cycle)` wraps time into `0..1` and handles negatives/NaN.
- Poses loop exactly: `poseAt(name, 0) === poseAt(name, cycle)`.

## Automatic rigs

- `fitRig(mask)` in `src/lib/rig.ts` reads a small alpha mask of the drawing and
  places a skeleton on the body. It returns `null` for shapes that are not a body
  (wider than tall, or a head as wide as the chest), so a cape never gets bones.
- The animator fits a rig in memory on first look; nothing is written until she
  drags a dot or taps "Fit bones".
- `Character.pose` can freeze a frame as a PNG for stories and the PDF.

## Renderer

- `src/components/stage.ts` holds the shared painting: `paintPose`, `poseToPng`
  and `paintActor`. The solo animator, pose saving and cartoon scenes all use it,
  so what she sees is what gets saved.
- 640 px canvas, sprite fitted with a 6 % pad.
- rAF loop caps `dt` at 0.08 s so a backgrounded tab cannot explode the motion.
- Bone overlay (lines + joint dots) is drawn when "Bones" is on; the active
  joint is highlighted while dragging.
- Joints are picked within 30 px; dragging updates the rig live, committing on
  pointer up.

## Persistence

- The rig is stored as `Character.rig` (optional, nullable) in IndexedDB.
- `Animator` keeps a local copy while dragging and calls `onRig` with
  `commit = false` for live updates and `commit = true` on release, so the
  database is not hammered mid-drag.
- "Reset bones" restores `DEFAULT_RIG` and saves.

## Tests

- `tests/rig.test.ts` — 23 tests covering joints, bone lengths, FK, squash/flip/
  drift, reading, mesh grid/weights, rest identity, localised bending, motions.
- `tests/e2e/animator.spec.ts` — draws a figure, animates it, proves the bones
  overlay adds ink, proves the jump lifts the figure > 20 px, walks/dances,
  freezes when paused, empty state.
