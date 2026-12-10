# What's next

Live status. Everything here was checked against the code on 2026-12-06, not copied
from the original plan.

| Status | Item | Where |
| --- | --- | --- |
| **Done** | Git history and GitHub remote | `intisor/MustaCreates` |
| **Done** | Sharing a finished cartoon | cartoon strip PNG in `Watch` |
| **Done** | Watched a 10-year-old make a story | `docs/ethnography/` |
| **Fixed** | Delete a cartoon from the gallery | card `⋯` → Delete → Undo |
| **Fixed** | Back-row heads overlap front-row heads | wider rows + per-row shrink |
| **Fixed** | Dropping near the top cuts off her head | `clampDropSpot` is scale-aware |
| **Fixed** | E2E suite has never run | Chromium; 41/41 pass |
| **Open** | No public URL | GitHub Pages returns 404 |
| **Fixed** | Service worker cache name was stale | `mustacreates-v3` |
| **Open — small** | Restoring a backup empties the shelf until reload | `App.importBackup` replaces state |
| **Fixed today** | `docs/architecture.md` described v2 storage and `Scene` | rewritten |
| **Deferred** | Props, transitions, voice-over, 9:16, persisted undo | see the end |

---

## 1. Share my cartoon — the only feature-level hole

This is the one thing a cartoon is *for*, and it is entirely absent: `grep -r
MediaRecorder src` returns nothing, and neither `Cartoons.tsx` nor `Watch.tsx` has
any export or share action. Stories export a PDF and per-page PNGs; cartoons export
nothing.

**Video (primary).** `MediaRecorder` over the same canvas the player uses, driven by
`renderCartoonFrame`, so the export cannot drift from the preview. 1080×1080, 30 fps,
real shot timings. A progress bar, because encoding takes seconds on a mid-range
phone.

**Comic strip (fallback).** One PNG per shot joined into a tall strip with the title
and credit. Not a consolation prize: on Android a WebM sometimes arrives in WhatsApp
as an unplayable grey box, while a picture always opens.

**Where the buttons go.** One Share button in `Watch` (where you'd want it), plus one
on the gallery card. Do not add three; that mistake was already made and undone for
stories (see "Exports" in `AGENTS.md`).

- [ ] `src/lib/exportCartoon.ts` — frame counts, total duration, strip order. Pure,
      unit tested.
- [ ] `src/components/cartoonVideo.ts` — canvas capture + `MediaRecorder`
- [ ] `src/components/cartoonStrip.ts` — shots composited into a strip
- [ ] Share in `Watch.tsx` and on `.cartoon-card`
- [ ] Progress, cancel, plain-language failure
- [ ] Check on a real Android phone, not just headless Chromium

**Risks.** Safari and older WebViews lack WebM; a long cartoon can exhaust encoder
memory; audio is out of scope.

## 2. Delete from the gallery — done

Each card now has a `⋯` menu with Open and Delete. Delete goes through
`App.removeCartoon`, so it is deferred by 6 s and offers Undo; there is no
`window.confirm` anywhere in the flow. Pinned by
`tests/e2e/cartoons.spec.ts` ("a cartoon deletes from the gallery card menu").

## 3. Two placement bugs, found by measuring

**Back rows overlap front rows.** `CROWD_ROWS` spaces rows 0.14–0.15 apart, but the
actor box is `y − 0.94 × scale` tall. At scale 0.52 the front row's head spans about
y 0.46–0.61, while row two at scale 0.46 spans about 0.37–0.50 — roughly 4% of the
stage, ~26 px at 640, straight over the front faces. Either widen the row spread to
~0.18 or shrink back rows harder.

**A low drop hides the head.** The editor clamps a drop to `y ≥ 0.2`, but with a 0.52
scale her box top is `0.2 − 0.49 = −0.29`, so the head is off the top of the stage,
right where the bubbles are. The clamp should depend on scale: for 0.52 the minimum
usable `y` is about 0.55. Clamp by the actor box, not by a constant.

Also worth a look while in there: `fitText` shrinks and ellipsises long speeches
correctly in unit tests, but nobody has looked at a four-line bubble on a phone.

## 4. E2E that actually runs

`tests/e2e/cartoons.spec.ts` is 176 lines and has **never executed**. The config asks
for `channel: 'msedge'`; this machine has no Edge and no Playwright browsers are
installed. Every check so far was an ad-hoc Chromium script in `/tmp`.

Pick Chromium (`npx playwright install chromium`, drop the channel) and run the whole
suite. It should cover: new cartoon → drop two characters → write a bubble → add a
shot → drag a cast dot between shots → reload → still there → Play.

Assert by role, label and text; expose state as `data-*` on the canvas
(`data-actors` already exists) rather than reading pixels.

## 5. A public URL

GitHub Pages returns 404 and there is no workflow, so the app lives only here. Either
publish through the workspace's Publish action, or add a Pages workflow. Note the app
is built for `/` base path — Pages under a subpath needs `base` set in
`vite.config.ts`.

## 6. Service worker

`public/sw.js` hardcodes `const CACHE = 'mustacreates-v1'`. Navigation is
network-first and assets cache-first, so a new hashed bundle is fetched — but rename
the cache to v2 so the old entries are dropped on activate rather than lingering.

---

## From the ten-year-old session

`docs/ethnography/README.md` has the full notes. The fixes it produced are listed
at the top of that file. What is left from it:

- **Starter packs.** Princess, unicorn, flower garden, space: three drawings, a
  place and a first line, one tap from the studio. The biggest win for a child.
- **Import merge.** Restoring a backup should add to the shelf, not replace the
  list until the next load.
- **A talk-together mode.** Phrase balloons while the stage is still visible was
  fixed by moving the words box; the next step is reading them aloud per shot.
- **A first-run path.** The studio already opens on a blank stage with drawing
  tools; add one line of text that says so.

## Deliberately deferred

Only worth doing if the app still feels thin in real use:

- **Situations and behaviours** — built: kept scenes (Moves and Scenes tabs in Her
  world). Next refinements that fit the same shape: a move that also moves the actor
  across the stage, and a saved scene that remembers the backdrop by picture rather
  than by id.
- **Props** — done: drawn things stand on the stage and sort by depth.
- **Transitions** between shots (a quick fade is enough).
- **Voice-over** — the obvious next want, but mixing audio into `MediaRecorder` is
  its own risk area. After video export is solid on the real phone.
- **9:16 frames** — everything is fractional, so this is a layout change, not a
  rewrite.
- **Undo across a reload** — history is in memory today. If losing a shot to a reload
  feels unfair, persist it.

## Flow

The app is now one top-to-bottom flow on `/` (draw → story → cartoon → your things),
with `#/things` as a single scrolling library. Remaining flow work:
- The editor still shows every panel at once; a step-by-step reveal for a first
  cartoon would help.
- A first-run path straight into a cartoon, skipping the story step.

## Order

1. Gallery delete + the two placement bugs (small, felt every session)
2. Playwright on Chromium, run the suite
3. Share my cartoon
4. Public URL
5. Whatever the phone reports
