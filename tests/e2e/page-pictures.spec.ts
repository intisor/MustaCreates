import { expect, test, type Page } from '@playwright/test'
import { sketchPng } from './fixture'

test.use({ viewport: { width: 480, height: 900 } })

async function addCharacter(page: Page, name: string) {
  await page.getByRole('link', { name: 'Cast' }).click()
  await page.getByRole('button', { name: /New character/ }).click()
  const sheet = page.locator('.sheet')
  await sheet.getByLabel('Name').fill(name)
  await sheet.locator('input[type="file"]').setInputFiles({
    name: 'sketch.png',
    mimeType: 'image/png',
    buffer: sketchPng(),
  })
  await expect(sheet.locator('img.sticker-img')).toBeVisible()
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.cast-card', { hasText: name })).toBeVisible()
}

type Shared = { name: string; type: string; size: number }

/** Records what would have gone to the share sheet instead of opening it. */
async function captureShare(page: Page) {
  await page.addInitScript(() => {
    const shared: Shared[] = []
    Object.defineProperty(window, '__shared', { value: shared })
    Object.defineProperty(navigator, 'canShare', {
      value: (data?: ShareData) => Array.isArray(data?.files) && data.files.length > 0,
      configurable: true,
    })
    Object.defineProperty(navigator, 'share', {
      value: async (data?: ShareData) => {
        for (const file of data?.files ?? []) {
          shared.push({ name: file.name, type: file.type, size: file.size })
        }
      },
      configurable: true,
    })
  })
}

declare global {
  interface Window {
    __shared?: Shared[]
  }
}

test('shares every page as a picture, not one PDF', async ({ page }) => {
  await captureShare(page)
  await page.goto('/')
  await addCharacter(page, 'Zara')

  await page.getByRole('link', { name: 'Stories' }).click()
  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill('Zara and the Moon')

  const first = page.locator('.page-card').first()
  await first.locator('textarea').fill('Zara climbed the hill and froze the river.')
  await first.locator('.cast-chip', { hasText: 'Zara' }).click()

  // A second page, so the export has to number and order more than one picture.
  await page.getByRole('button', { name: 'Add a page' }).click()
  await page.locator('.page-card').nth(1).locator('textarea').fill('The moon said thank you.')

  await page.getByRole('button', { name: 'Share pictures' }).click()

  await expect
    .poll(async () => page.evaluate(() => window.__shared?.length ?? 0), { timeout: 20_000 })
    .toBe(3)

  const shared = await page.evaluate(() => window.__shared ?? [])
  // Cover, then each page, in reading order.
  expect(shared.map((file) => file.name)).toEqual([
    '01-cover.png',
    '02-page-1.png',
    '03-page-2.png',
  ])
  for (const file of shared) {
    expect(file.type).toBe('image/png')
    // A real rendered page, not an empty canvas.
    expect(file.size).toBeGreaterThan(2_000)
  }
})

test('falls back to one downloadable zip when there is no share sheet', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
  })
  await page.goto('/')
  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill('The Ice Bridge')
  await page.locator('.page-card').first().locator('textarea').fill('It was cold.')

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Share pictures' }).click()
  const file = await download

  expect(file.suggestedFilename()).toBe('the-ice-bridge-pictures.zip')
  const path = await file.path()
  expect(path, 'the browser should save the zip').toBeTruthy()
})

test('a slow export counts its pictures instead of looking frozen', async ({ page }) => {
  await captureShare(page)
  // Slow the canvas encode, the way a mid-range phone behaves on a big page.
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.toBlob
    HTMLCanvasElement.prototype.toBlob = function slow(callback, type, quality) {
      window.setTimeout(() => original.call(this, callback, type, quality), 250)
    }
  })

  await page.goto('/')
  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill('Slow story')
  await page.locator('.page-card').first().locator('textarea').fill('Page one.')
  await page.getByRole('button', { name: 'Add a page' }).click()
  await page.locator('.page-card').nth(1).locator('textarea').fill('Page two.')

  await page.getByRole('button', { name: 'Share pictures' }).click()

  const status = page.locator('.editor-progress')
  // Three pictures: a cover and two pages.
  await expect(status).toContainText('of 3')
  await expect(status).toHaveCount(0, { timeout: 30_000 })
  expect(await page.evaluate(() => window.__shared?.length ?? 0)).toBe(3)
})

test('a story with no pages still makes a cover picture', async ({ page }) => {
  await captureShare(page)
  await page.goto('/')
  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill('Just a Cover')
  await page.locator('.page-card').first().getByRole('button', { name: 'Delete page' }).click()

  await page.getByRole('button', { name: 'Share pictures' }).click()
  await expect
    .poll(async () => page.evaluate(() => window.__shared?.length ?? 0), { timeout: 20_000 })
    .toBe(1)
  const shared = await page.evaluate(() => window.__shared ?? [])
  expect(shared[0].name).toBe('01-cover.png')
})
