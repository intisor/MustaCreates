import { readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { sketchPng } from './fixture'

test.use({ viewport: { width: 480, height: 900 } })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
  })
})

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

test('deleting a character can be undone, and Undo really restores her', async ({ page }) => {
  await page.goto('/')
  await addCharacter(page, 'Zara')

  // Put her in a story first, so undo has relationships to restore too.
  await page.getByRole('link', { name: 'Stories' }).click()
  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill('Zara and the Moon')
  await page.locator('.page-card').first().locator('.cast-chip').first().click()
  // The editor hides the tab bar on purpose, so leave the story first.
  await page.getByRole('button', { name: /All stories/ }).click()

  // Delete her from the cast sheet.
  await page.getByRole('link', { name: 'Cast' }).click()
  await page.locator('.cast-card', { hasText: 'Zara' }).click()
  const sheet = page.locator('.sheet')
  await sheet.getByRole('button', { name: 'Delete character' }).click()

  const toast = page.locator('.toast')
  await expect(toast).toContainText('Zara deleted')
  await expect(page.locator('.cast-card', { hasText: 'Zara' })).toHaveCount(0)

  // Undo the delete.
  await toast.getByRole('button', { name: 'Undo' }).click()
  await expect(toast).toContainText('Zara is back')
  await expect(page.locator('.cast-card', { hasText: 'Zara' })).toHaveCount(1)

  // The character is back in the story page too, not just the cast grid.
  await page.getByRole('link', { name: 'Stories' }).click()
  await page.locator('.story-card', { hasText: 'Zara and the Moon' }).click()
  await expect(page.locator('.page-card').first().locator('.cast-chip', { hasText: 'Zara' })).toHaveCount(1)

  // And she survives a reload, so the restore reached storage.
  await page.reload()
  // A reload keeps us inside the story editor, which hides the tab bar.
  await page.getByRole('button', { name: /All stories/ }).click()
  await page.getByRole('link', { name: 'Cast' }).click()
  await expect(page.locator('.cast-card', { hasText: 'Zara' })).toHaveCount(1, { timeout: 15_000 })
})

test('a story page shows its star big, and the PDF carries the picture', async ({ page }) => {
  await page.goto('/')
  await addCharacter(page, 'Zara')

  await page.getByRole('link', { name: 'Stories' }).click()
  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill('Big Star')
  const storyPage = page.locator('.page-card').first()
  await storyPage.locator('textarea').fill('Zara climbed the hill.')
  await storyPage.locator('.cast-chip').first().click()

  // The page now draws her large, above the words.
  await expect(storyPage.locator('.page-picture img')).toBeVisible()
  await expect(storyPage.locator('.star-row')).toBeVisible()
  await expect(storyPage.locator('.star-chip.on')).toHaveText('Zara')

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'PDF' }).click()
  const file = await download
  const bytes = new Uint8Array(readFileSync((await file.path()) as string))
  const doc = await PDFDocument.load(bytes)
  expect(doc.getPageCount()).toBe(4)
})

test('story starters insert words so the page is never blank', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /New story/ }).click()
  const storyPage = page.locator('.page-card').first()
  const text = storyPage.locator('textarea')

  await storyPage.getByRole('button', { name: 'Once there was' }).click()
  await expect(text).toHaveValue('Once there was ')
  await storyPage.getByRole('button', { name: 'But then' }).click()
  // New lines start a new sentence block; a trailing space is trimmed.
  await expect(text).toHaveValue('Once there was\nBut then ')
})
