# Testing

## Unit tests (Vitest)

```bash
npm test          # one run
npm run test:watch
```

- Config: `vitest.config.ts` (Node environment).
- DB tests import `fake-indexeddb` directly.
- Keep pure logic in `src/lib/*.ts` so it can be tested in Node without a DOM.

## End-to-end (Playwright)

```bash
npm run test:e2e
```

- Config: `playwright.config.ts` — `channel: 'msedge'`, `workers: 1`,
  `reuseExistingServer: true`, port 4175, 120 s timeout.
- Specs live in `tests/e2e/`: `sketch`, `sketch-touch`, `sticker`, `story-pdf`,
  `animator`, `loop`, `cartoons`, `reading`, `narration`, `page-pictures`,
  `picture-book`, `offline`.
- Mouse specs drive the real UI. Touch specs use CDP `Input.dispatchTouchEvent`
  through a real browser context to test pointer guards.

## Smoke

```bash
npm run smoke
```

Checks the built bundle is served with the right content types and that the
service worker caches assets.

## Full gate

```bash
npm run verify
```

Runs build, unit tests, smoke and e2e in order. Run this before declaring a
change done.

## Tips

- Capture exit codes without losing them: `cmd > /tmp/x.log 2>&1; echo EXIT=$?`.
- When filtering output through a pipe, preserve the tested command's exit
  status (`pipefail` or explicit capture).
- The Playwright web server reuses an existing one; if a stale server is running
  on 4175, kill it first.
- Do not weaken assertions or add lint/type suppressions to make a check pass.
