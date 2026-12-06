# Sketch pad

The sketch pad (`src/components/SketchPad.tsx`) lets her draw a character
directly on the screen, instead of photographing a notebook drawing.

## Canvas

- 720 x 720 px canvas, `touch-action: none` so a finger never scrolls the page.
- Draws onto a transparent canvas; the paper look comes from CSS, so erasing
  clears pixels rather than painting white.
- `canvasToSticker` in `src/lib/image.ts` trims the empty border and encodes a PNG.

## Colour pen

- 16 ready swatches in `SKETCH_COLORS` (`src/lib/sketch.ts`), no colour picker.
- 3 pen sizes: thin (8), medium (16), thick (28).
- Eraser toggle, clear button, 15-step undo.

## Pressure

- `pressureOf(pointerType, pressure)` returns 0.5 for finger/mouse and the
  reported pressure (clamped to 0..1) for a pen.
- `penWidth(base, pressure)` = `base * (0.55 + 0.9 * press)`, so half pressure
  draws exactly the chosen size, a light touch is fine and a firm press is bold.
- Strokes interpolate width between samples, so a press that ramps up mid-stroke
  tapers naturally.
- Dab spacing adapts to width, so thick strokes stay light on the phone.

## Stroke maths

- `strokeDots(from, to, spacing)` interpolates dots between pointer samples so a
  fast swipe still draws one unbroken line. Default spacing 2 px.
- The last dot is always the pointer position, so the stroke ends exactly on it.
- `strokeDots` is pure and tested in Node (`tests/sketch.test.ts`).

## Pointer handling

- Each stroke records its owning `pointerId`; move/up events from other pointers
  are ignored, so a second finger cannot join the stroke or add an undo step.
- `undoRun` counter drops stale async undos if a new stroke started.
- `hasInk` (via `contentBounds`) disables "Use this drawing" on a blank canvas.

## Tests

- `tests/sketch.test.ts` — palette shape, sizes, stroke dot counts, pressure.
- `tests/e2e/sketch.spec.ts` — draws a sticker, undo + eraser remove ink.
- `tests/e2e/sketch-touch.spec.ts` — real CDP touch: finger draws without
  scrolling; a second finger cannot join.
