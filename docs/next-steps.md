# What's next

Status as of this writing: the crowd studio is built and working. A cartoon is a
list of shots; you can drop a dozen characters on a stage, drag them, move them
between shots, and give several of them bubbles in the same shot. The gallery and
the player both paint through the same renderer as the editor.

Everything below is what is **not** done, in the order I would do it.

| # | Work | Why it matters | Size |
| --- | --- | --- | --- |
| 1 | Push to GitHub | The four commits only exist on this machine | 5 min, needs your account |
| 2 | Send my cartoon (video + strip) | A cartoon you cannot show anyone is a dead end | L |
| 3 | Docs catch-up | `AGENTS.md` and `docs/cartoons.md` still describe the old one-scene model | S |
| 4 | E2E coverage that actually runs | The cartoon spec has never executed | M |
| 5 | Comfort fixes found while testing | Back-row heads, long-speech squeeze, touch dragging | S |
| 6 | Richer shots (M4) | Props, transitions, voice — only if 2–5 still feel light | L |

---

## 1. Push the repository

There is no Git remote in this workspace and no GitHub credentials, so the history
is local only. `download/` holds a ZIP of the whole folder **including `.git`**, so
the four commits survive the move.

```bash
unzip mustacreates-repo.zip -d mustacreates
cd mustacreates
git log --oneline                 # 4 commits
git remote add origin git@github.com:<you>/mustacreates.git
git push -u origin master
```

If GitHub gets connected to this workspace instead, I can add the remote and push
from here without the ZIP.

## 2. Send my cartoon — the M3 milestone

The one thing a cartoon is for is showing somebody. Stories already export a PDF
and page pictures; cartoons export nothing.

**Video (primary).** `MediaRecorder` over the existing canvas, driven by
`renderCartoonFrame` so the export cannot drift from the preview. 1080×1080,
30 fps, real shot timings. Show a progress bar, because encoding a long cartoon on
a mid-range phone takes seconds, not milliseconds.

**Comic strip (fallback).** If `MediaRecorder` is missing or the encode is slow,
produce one PNG per shot, joined into a single tall strip with the title and credit.
This is not a consolation prize: on Android a WebM sometimes arrives in WhatsApp as
an unplayable grey box, while a picture always opens.

**Where the buttons go.** One Share button on the gallery card and one in the
editor's top bar. Do not add three export buttons; that mistake was already made
and undone for stories (see "Exports" in `AGENTS.md`).

- [ ] `src/lib/exportCartoon.ts` — timing maths, pure and unit tested
      (frame count per shot, total duration, strip page order)
- [ ] `src/components/cartoonVideo.ts` — canvas capture + `MediaRecorder`
- [ ] `src/components/cartoonStrip.ts` — shot PNGs composited into a strip
- [ ] Share button in `Cartoons.tsx` and `CartoonEditor.tsx`
- [ ] Progress UI, cancel, and a plain-language failure message
- [ ] Tests: pure timing/strip maths, plus a manual check on a real phone

**Known risks** (from the plan doc): Safari and older WebViews lack WebM; a long
cartoon can exceed the encoder's memory; audio is deliberately out of scope.

## 3. Docs catch-up

These are wrong today and will mislead the next person, human or agent:

- `AGENTS.md` says IndexedDB is **version 2** with three stores, and that a cartoon
  is a `Scene` painted by `SceneStage.tsx` (deleted). It is version 3, four stores,
  and the stage is `CartoonStage.tsx`.
- `docs/cartoons.md` describes the one-scene model with `words`/`speakerId`.
- `docs/cartoon-studio-plan.md` still says "Status: plan, not built yet".

The new shape to document: `Cartoon` → `Shot[]` → `Actor[]` + `Line[]`, plus the
crowd rules (`nextSpot` rows, `crowdScale`), bubble stacking, and the undo history.

- [ ] Rewrite the Cartoons section of `AGENTS.md`; fix the storage version
- [ ] Rewrite `docs/cartoons.md` around shots
- [ ] Mark the plan doc as delivered, with a pointer to this file for what's left
- [ ] Note the "no empty bubbles on drop" decision so it is not re-added

## 4. E2E coverage that runs

`tests/e2e/cartoons.spec.ts` is written but has **never run**: the Playwright config
asks for `channel: 'msedge'` and this machine has no Edge. Every earlier check was
done with an ad-hoc Chromium script in `/tmp`.

Two options, both fine:

1. Use Chromium (`npx playwright install chromium`) and drop the channel. Cheapest,
   and what the CI-free workspace can actually run.
2. Keep Edge for the real phone-like rendering, and document that the suite needs a
   desktop with Edge installed.

The spec should cover: new cartoon → drop two characters → write a bubble → add a
shot → drag a cast dot between shots → reload → still there → Play → shot advances.
Assert by role, label and text; expose stage state as `data-*` on the canvas
(`data-actors`, `data-shots`) rather than reading draw pixels.

- [ ] Pick Chromium, install it, run `npm run test:e2e`
- [ ] Add a `watch.spec.ts` that plays a two-shot cartoon through
- [ ] Make `npm run verify` pass end to end

## 5. Comfort fixes from live testing

Small, concrete, each found during the crowd check:

- **Back rows sit on front rows.** Row spacing is 0.15 of the stage; at 0.52 scale a
  head is roughly 0.09 tall, so a back head can overlap a front head. Widen the
  spread or shrink back rows a little more.
- **Long speeches.** `fitText` shrinks and ellipsises correctly in unit tests, but
  nobody has looked at a four-line bubble on a phone.
- **Touch dragging.** Dragging a placed actor works with a pointer, but dragging
  *from the tray* is HTML5 drag-and-drop, which does not fire on touch. Tapping the
  tray is the fallback; make that obvious (or implement pointer-based tray drag).
- **Same character twice.** Handled and numbered in the pickers, but never tried by
  a real 10-year-old. Worth watching before adding features.
- **Undo across a reload** is intentionally not kept (history is in memory). If she
  loses a shot by reloading, that will feel unfair; decide whether to persist it.

## 6. Richer shots — only after the above

Deferred on purpose. Add these only if the app still feels thin in real use:

- Props: sun, tree, cloud, ground line — drawn from the same renderer, positioned
  like actors so dragging already works.
- Transitions between shots (a quick fade is enough).
- Voice-over: the obvious next want, but mixing audio into `MediaRecorder` is its
  own risk area. Do it after video export is solid on the actual phone.
- Vertical (9:16) frames. Everything is fractional, so this is a resolution and
  layout change, not a rewrite.

---

## Order of work

1. Push (or connect GitHub).
2. Docs catch-up — cheap, and it stops the next change being built on a wrong map.
3. E2E running — so the export work lands on a suite that can catch breakage.
4. Send my cartoon.
5. Comfort fixes, as reports come in.
6. Richer shots, if wanted.
