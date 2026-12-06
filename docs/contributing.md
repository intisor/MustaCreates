# Contributing

## Dev workflow

1. `npm install`
2. `npm run dev` (http://127.0.0.1:5173)
3. Make a small, scoped change.
4. `npm run build && npm test` (and the affected e2e spec).
5. `npm run verify` before finishing.

## Code style

- TypeScript strict; `noUnusedLocals` and `noUnusedParameters` are on. Unused
  imports/locals fail the build.
- Prefer editing existing files over creating new ones; keep changes minimal.
- Pure maths in `src/lib/*.ts`, no DOM/canvas there. Canvas work in components.
- One CSS file (`src/styles.css`) with CSS variables for the palette.
- Hash routing only; no server-side routes.

## Adding a motion

1. Add the name to `MotionName` in `src/lib/motions.ts`.
2. Add an entry to `MOTIONS` (label, seconds, hint).
3. Add a branch in `poseAt` returning a `Pose`.
4. Add a button label is automatic (driven by `MOTIONS`).
5. Add unit coverage in `tests/rig.test.ts` if the motion has a notable invariant.

## Adding a colour

Append to `SKETCH_COLORS` in `src/lib/sketch.ts`. Names must match
`/^[a-z]+$/`, values `/^#[0-9a-f]{6}$/`. The first swatch stays `ink`.

## Adding a screen

1. Create `src/screens/Foo.tsx`.
2. Import it in `src/App.tsx` and add a route branch + (if top-level) a tab
   link in the `.tabbar`.
3. Keep the empty state friendly and link back to where work happens.

## Performance budget

Target is a shared Android phone. Keep the main bundle small (pdf-lib lazy).
The animation stage is a 640 px canvas with a 9 x 11 skinning grid (216
triangles); do not raise the grid density without profiling on a real device.

## Do not

- Do not add a backend, auth, database server, or AI calls at runtime.
- Do not commit secrets or API keys; none are needed for this app.
- Do not weaken tests or add lint/type suppressions to make checks pass.
- Do not deploy or publish without the user asking.
