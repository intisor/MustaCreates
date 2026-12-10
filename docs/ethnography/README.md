# Watching a ten-year-old make a story

Field notes from one real session on this build, on 10 December 2026.

I sat with the app as a first-time user would: a new profile, a phone-sized screen
(390 × 844), one story in mind, nobody to ask. I drew two characters, made a
four-page story, built a cartoon and shared both. What follows is what the app did
well, what stopped me, and what to change before a child uses it alone.

## What I made

**Princess Lulu and the Flower Garden** — two pages, two drawings, one cartoon shot.

> **Page 1.** Once there was a princess called Lulu who loved flowers more than
> anything. One morning a unicorn stood in her garden, and its horn was full of
> tiny roses.
>
> **Page 2.** “I can grow a flower with my horn,” said the unicorn. So Lulu
> clapped, and the whole garden bloomed pink.

The exported pages and the cartoon strip are in
[`artifacts/`](artifacts/), and the app's own screenshots are in this folder. The
story now also lives in the studio browser, next to her own work; it was moved in
through **Settings → Restore from a backup**, not by hand.

![The reader](11-reader.png)

First screen, the drawn cast on the meadow, and the same card before and after the
cast is ready:

| | |
| --- | --- |
| ![First screen](01-first-screen.png) | ![Princess on stage](03-princess-on-stage.png) |
| ![Empty card](16-gallery-empty-cast.png) | ![Card with cast](17-gallery-loaded.png) |

## How the session went

| Step | What happened |
| --- | --- |
| Open the app | The studio opens on a blank stage with a title already suggested and drawing tools open. No text says “draw here”. |
| Draw a princess | Easy and satisfying. Finger/mouse strokes appear at once, the crown and dress read clearly, the white background disappears on its own. |
| Name her | Her name was chosen for her (**Nia**). There was no way to change it in the studio. I had to open **Things → People → her card** to type “Princess Lulu”. |
| Add a unicorn | Tapping her cast chip dropped her at exactly the princess's spot, so the two drawings sat on top of each other. |
| Make her talk | The words box is 870 px below the stage. After scrolling to it, the stage is 451 px above the screen, so I typed blind. |
| Tell the story | The shelf and the story editor are clear and quick. Story starters and cast chips are good. |
| Read it | Lovely: big page, title, “Tap to begin”, page dots. The counter says **1 / 4** for a two-page story. |
| Make the cartoon | Meadow, two lines, Play. Readable, cute, watchable. |
| Share | The story pictures are beautiful. The cartoon strip is good. The ZIP fallback is **corrupt** (see P0-6). |

## Fixed after this session

| Finding | What changed |
| --- | --- |
| ZIP rejected by strict readers | `makeZip` now writes a central-directory size that ends at the end record. Python `zipfile` opens it; a unit test locks the arithmetic. |
| Words 870 px below the stage | The words box and the name prompt moved above the action buttons; the filmstrip is below them. The stage stays on screen while she types. |
| 34 small tap targets | Library links, brushes, colours, speaker pills and ring buttons are at least 44 px. |
| No way to name a drawing | Putting a person on stage asks “What is her name?” with her deck name already in the box, and saves in one tap. |
| Everyone stacked on one spot | A tapped cast chip and a freshly drawn character both take `nextSpot()`; only a finger drop uses the finger position. |
| Gallery card with no cast | Cards repaint when the drawings finish loading. |
| 96 MB downloaded without asking | The pose model is now one labelled button in the animator (“Find her joints (66 MB, once)”). Nothing downloads on its own; the instant silhouette rig still runs. |
| Play pill over the details | The meta line reserves room for the pill. |
| “1 / 4” for a two-page story | The reader says **Cover**, then `1 / 2`, then **The end**. |
| Export bar over the text | The editor keeps 124 px clear at the bottom. |
| Long title cut off | Story and cartoon titles wrap to a second line. |
| Starter chips clipped | The starter row wraps. |
| Half-black player | The stage uses more height and the title gets its own row. |
| Stale `AGENTS.md` | Storage is documented as v5 (eight stores), `/` as the studio, the pose helper as opt-in. |

Two product bugs were found while making the checks pass: the editor's **All stories**
link pointed at `/` (now the cartoon studio) and left her in the wrong place, and a
cartoon export/backup import left the shelf showing only imported work until a
reload. The link is fixed; the import still replaces the in-memory list until the
next load, which is worth a follow-up.

![The studio after the fixes](29-story-in-studio-fixed.png)

Measured after the fixes, at 390 × 844: the stage ends at 575 px and the words box
runs 595–763 px, so both fit on one screen. No studio button is under 44 px
(0 of 20 measured). The gallery paints its cast within 900 ms. The reader reads
**Cover**, **1 / 2**, **2 / 2**.

## Numbers from the session

| Measure | Value |
| --- | --- |
| Boot to the studio | 1.6 s (dev server, desktop) |
| Tap targets smaller than 44 px | **34 of 51** on the first screen |
| Top nav links (**Cartoons / Things / Stories**) | 58 × **18** px |
| Brush buttons / Person–Thing–Place pills | 28 px / 31 px tall |
| Stage top → words box | **870 px** (a phone screen is 844 px) |
| Network on the first drawing | **96 MB**: 66 MB pose model + 30 MB ONNX WASM + 3 MB loader |
| Console errors | none |
| Horizontal overflow at 390 px | none |

## What worked well

- **Drawing on the stage** is the best part of the app. It needs no explanation once
  you start, and the cut-out is automatically clean.
- **The story shelf and reader** are the most finished part. The reader gives a page
  room, sets the title big and tells her what to tap.
- **Share pictures** produced 1080 × 1440 pages with her name in the credit line,
  ready for WhatsApp. This is the right export for a phone.
- **The stage and bubbles** are readable, and the cartoon strip shows exactly what
  the editor showed.
- Nothing crashed, nothing was lost on reload, and there was no horizontal scroll.

## What to fix

### P0 — stops a child

**1. She cannot see her character while typing what she says.**
The stage and the words box are in two separate halves of a 1714 px page. Typing
also opens the keyboard, which hides another ~40% of the screen.
*Where:* `src/screens/Studio.tsx` — `.studio-stage-col` then `.studio-rail`
(`styles.css:3878`).
*Fix:* on screens under 900 px, move the words box directly under the stage as a
sticky composer, or open it as a bottom sheet over the stage while typing. Keep the
rail for motions, places and holds.

**2. A drawn character is named for her, with no way to name her in place.**
She drew a princess and got “Nia”. Renaming meant leaving the studio, finding the
person under **Things**, opening a sheet and saving.
*Where:* `src/App.tsx` (`addDrawnCharacter`, `pickName`) and the cast tray in
`Studio.tsx` (the chip has no menu).
*Fix:* after **Put on stage**, show a small chip beside the new character: “Call her
____”, pre-filled with the chosen name and saved on blur. Also add “Rename” to the
cast chip menu.

**3. Tapping a cast chip puts everyone in the same spot.**
`dropActor(character.id, 0.5, 0.88)` is hard-coded, so the second tap lands exactly
on the first. I got a unicorn standing inside a princess.
*Where:* `src/screens/Studio.tsx:843` (and the same pattern in `CartoonEditor.tsx`).
*Fix:* pass no position and use `nextSpot(shot.actors)` for a tap, as the drag path
already does; keep the hard-coded spot only when the stage is empty.

**4. The AI pose download is 96 MB, unannounced.**
Drawing one character starts `poseAi` on its own: 66 MB model + 30 MB WASM. On a
shared Android phone on mobile data this is a long silent stall, a data bill, and
another 96 MB of storage. The service worker does not pre-cache it, so it repeats
whenever storage is cleared.
*Where:* `src/App.tsx` (`addDrawnCharacter`, the auto-scan effect) and
`src/components/poseAi.ts`.
*Fix:* run it only when she taps **Joints** / “Make it move”, ask once (“This helps
her bend. 66 MB, download now?”), show a progress bar, and cache the model in the
service worker with a version bump. Keep `fitRig` as the instant fallback.

**5. The gallery card paints before the cast is ready.**
At 300 ms the card shows the background and the bubble but **no characters**; at
2.8 s the cast is there. The layouts live in a ref and nothing re-renders when they
arrive, so the empty card can stay.
*Where:* `src/screens/Cartoons.tsx:84` (`layouts.current.set`, no state) with the
paint effect keyed on `[first, lookup, scratch, moves]`.
*Fix:* hold the loaded layouts in state (or bump a `ready` counter) and repaint when
they resolve; until then draw a soft placeholder rather than a stage with no cast.

**6. “Share pictures” writes a ZIP that strict readers reject.**
The end-of-central-directory record reports a central-directory size that includes
its own 22 bytes. `unzip` extracts with a warning; Python's `zipfile` refuses
(“Bad magic number for central directory”), and Windows Explorer is likely to
refuse too. The unit tests check signatures, not this field.
*Where:* `src/lib/zip.ts:130` — `directory.u32(directory.bytes.length)`.
*Fix:* write the size of the entries only (`cdSize = 46 * n + sum(name lengths)`),
and add a test that reads the archive with an independent reader (Node's
`zlib` cannot; a tiny in-test parser that follows the EOCD offsets can).

**7. Small tap targets.**
34 of 51 targets are under 44 px. The three library links are 18 px tall, the
brushes 28 px, the Person/Thing/Place pills 31 px. A child's fingertip is about
9 mm, roughly 34–44 px.
*Where:* `src/styles.css` — `.studio-library-links`, `.studio-draw-sizes`,
`.studio-draw-kinds`.
*Fix:* 44 px minimum (48 px for primary actions), and give the library links a
pill background so they read as buttons rather than footnotes.

### P1 — rough edges she will notice

**8. The Play pill covers the card's details.**
“1 shot · 2.6s · just now” runs under the black Play button on the gallery card.
*Where:* `Cartoons.tsx` `.cartoon-play` over `.story-meta`.
*Fix:* reserve space for the pill, or move Play into the card's footer row.

**9. The reader counts pages she did not make.**
A two-page story shows **1 / 4** (cover, two pages, end page). A child counts the
dots and the number.
*Where:* `src/screens/Reader.tsx`.
*Fix:* label the cover and the end page (“Cover”, “The end”) instead of numbering
them, or count only real pages.

**10. The fixed export bar sits on top of the text.**
In the story editor the last line of page 2 is under the “PDF / Share pictures” bar.
*Where:* `src/styles.css` `.editor-bar` with no matching bottom padding on `.editor`.
*Fix:* `padding-bottom` equal to the bar height plus the safe area.

**11. Long titles are cut with no hint.**
The title box shows “Princess Lulu and the I” at 390 px. It scrolls while typing,
but nothing suggests the rest exists.
*Where:* `Editor.tsx` / `Studio.tsx` `input.title-input` / `.studio-title-input`.
*Fix:* allow wrapping to two lines for titles, or show the full title above the
field while it is focused.

**12. Story starter chips overflow silently.**
“Suddenly” is clipped at the right edge with no fade or arrow.
*Where:* `Editor.tsx` `.starter-row`.
*Fix:* add a scroll fade, or wrap to a second row.

**13. The player leaves half the screen black.**
At 390 × 844 the square stage takes the top half; the controls sit at the bottom
and the title truncates to “My car…”. The cartoon is right, the page is not.
*Where:* `src/screens/Watch.tsx`.
*Fix:* size the stage to the available height, show the full title above controls,
and use the spare space for the words and the shot dots.

### P2 — documentation drift (this will bite the next agent)

`AGENTS.md` and `docs/` still describe IndexedDB v3, four stores, no AI at runtime,
and “cartoons export nothing”. The code is v4 with `props` and `backdrops`,
`onnxruntime-web` plus a 63 MB model, a `Studio` screen at `/`, a share button and a
cartoon strip export. The invariants list is still good; the storage and AI sections
are stale and need a pass before the next feature.

## What to add next, for a ten-year-old

1. **Starter packs.** “Princess”, “Unicorn”, “Flower garden”, “Space” — three or four
   ready drawings plus a place and a first line, one tap from the first screen. She
   wants to play with the story, not spend twenty minutes drawing it.
2. **A name moment.** One sentence and one box right after the drawing: “What is
   her name?” It is the moment the drawing becomes *hers*.
3. **A talk-together mode.** Tap her, type, hear it in a bubble while the stage is
   still on screen (P0-1).
4. **Keep the story and the cartoon in one place.** The same cast, the same place;
   “make this page into a cartoon” would join steps 2 and 3 of the shelf.
5. **A small cast of default characters.** An empty app asks her to draw before she
   can play. Two simple starter characters and a meadow would let her make a first
   cartoon in one tap and replace them when she is ready.

## How to repeat this

The session used a clean Chromium profile at 390 × 844, real mouse input, and the
dev server at `http://127.0.0.1:5173/`. Screenshots were taken at each step; the
story and cartoon exports were downloaded through the app's own buttons. The profile
lived in a temp folder and is not committed — the story above is the record.

## Priority order

| Order | Item | Effort |
| --- | --- | --- |
| 1 | ZIP central-directory size (P0-6) | one line + a test |
| 2 | Words beside the stage (P0-1) | one layout change |
| 3 | 44 px targets (P0-7) | CSS only |
| 4 | Name her on the spot (P0-2) | small |
| 5 | Stop stacking actors on tap (P0-3) | small |
| 6 | Gallery repaint when cast loads (P0-5) | small |
| 7 | Ask before the 96 MB download (P0-4) | medium |
| 8 | Player, reader count, export bar (P1) | small each |
| 9 | Refresh `AGENTS.md` and `docs/` (P2) | medium |
