<p align="center">
  <img src="./assets/hero-banner.svg" alt="MustaCreates — Offline-First Story and Animation Studio" width="100%" />
</p>

<p align="center">
  <a href="https://musta.intitech.dev"><img src="https://img.shields.io/badge/Live-musta.intitech.dev-09090b?style=flat-square&labelColor=09090b&color=22c55e" alt="Live" /></a>
  <img src="https://img.shields.io/badge/Storage-IndexedDB-09090b?style=flat-square&labelColor=09090b&color=27272a" alt="IndexedDB" />
  <img src="https://img.shields.io/badge/Export-pdf--lib-09090b?style=flat-square&labelColor=09090b&color=27272a" alt="pdf-lib" />
  <a href="https://intitech.dev/"><img src="https://img.shields.io/badge/Built%20by-INTITECH-09090b?style=flat-square&labelColor=09090b&color=27272a" alt="INTITECH" /></a>
</p>

# MustaCreates

A pocket story and animation studio that runs entirely in the browser. It is built
for one user — Mustaeenah — and tuned for her shared Android phone: offline
first, no accounts, no server, no heavy dependencies.

## What it does

- **Stories.** Write illustrated storybooks page by page, pick which characters
  appear on each page, then export a real PDF storybook (cover, cast page, story
  pages, back cover) with a "Made in MustaCreates" credit. A full-screen reader
  turns the pages, and the phone's own voice can read them aloud.
- **Cartoons.** Put the cast on a stage with a background, drag them into place,
  give each one a motion, and write a speech bubble with a speaker.
- **Cast.** Keep a cast of characters with name, age, powers, fear and notes.
  Each character carries a drawing.
- **Drawings two ways.** Photograph a notebook drawing and turn it into a
  transparent sticker, or draw straight onto the screen with a colour pen (16
  ready colours, pressure-sensitive ink with a stylus, eraser, 15-step undo).
- **Animation.** Give a drawing a skeleton and make it walk, run, jump, dance,
  wave or spin. Bones are draggable so the rig fits the drawing.
- **Offline and private.** Everything lives in IndexedDB on the device. A
  service worker caches the app so it works with no connection, and
  `navigator.storage.persist()` is requested on first load. Back up and restore
  the whole studio as a single JSON file.

## Getting started

```bash
npm install
npm run dev          # http://127.0.0.1:5173
```

Other scripts:

| Script | What it does |
| --- | --- |
| `npm run build` | Type-check (`tsc --noEmit`) then Vite build |
| `npm run preview` | Serve the production build |
| `npm test` | Unit tests (Vitest) |
| `npm run test:e2e` | End-to-end tests (Playwright, Chromium/Edge) |
| `npm run smoke` | Check the built bundle is served correctly |
| `npm run verify` | build + unit tests + smoke + e2e, in that order |

## Tech stack

- React 18 + TypeScript (strict), Vite
- `pdf-lib` for PDF export (loaded on demand, so it stays out of the main bundle)
- IndexedDB for storage, a hand-written service worker for offline use
- No backend, no auth, no AI calls at runtime

## Project layout

```
src/
  App.tsx              routing, state, autosave, backup import
  db.ts                IndexedDB (projects, characters)
  types.ts             Character, StoryPage, Project
  components/          CharacterSheet, SketchPad, AnimStage, SceneStage,
                       stage, actorAssets, SettingsSheet
  lib/                 pure helpers (see docs/architecture.md), incl. cartoon.ts
  screens/             Shelf, Cast, Editor, Reader, Animator, Cartoons,
                       CartoonEditor
  styles.css
tests/                 Vitest unit tests
tests/e2e/             Playwright specs (mouse + real CDP touch)
public/                manifest, icons, service worker
docs/                  architecture, cartoons, animation, pdf, testing, next steps
```

## Documentation

- [Architecture](docs/architecture.md) — data model, routing, storage, autosave
- [Sketch pad](docs/sketch-pad.md) — drawing, colour pen, pressure, eraser, undo
- [Animation](docs/animation.md) — skeleton, mesh skinning, motions, renderer
- [Cartoons](docs/cartoons.md) — shots, crowds, speech bubbles, the player
- [PDF export](docs/pdf-export.md) — storybook layout
- [Testing](docs/testing.md) — unit + e2e, touch tests, how to run
- [Contributing](docs/contributing.md) — dev workflow, adding motions, code style
- [What's next](docs/next-steps.md) — the open work, in priority order

## Brand

Brand name is **MustaCreates**. Exported work is credited "Made in MustaCreates by
Mustaeenah". UI copy is English, warm but not babyish.

## Licence

Personal project. Code may be reused; the artwork and stories belong to their author.


---

Built by [INTITECH](https://intitech.dev/) · [github.com/intisor](https://github.com/intisor)
