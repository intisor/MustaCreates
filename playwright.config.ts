import { defineConfig } from '@playwright/test'

const PORT = 4175

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    // Chromium, not a branded channel: the suite has to run where the project
    // runs. `npm run test:e2e:browser` after a fresh clone installs it.
    browserName: 'chromium',
    acceptDownloads: true,
    trace: 'off',
  },
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: `http://127.0.0.1:${PORT}`,
    reuseExistingServer: true,
    timeout: 120_000,
  },
})
