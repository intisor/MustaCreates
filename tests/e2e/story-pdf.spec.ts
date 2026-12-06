import { readFileSync } from 'node:fs'
import { PDFDocument } from 'pdf-lib'
import { expect, test, type Page } from '@playwright/test'
import { pdfStreamText } from '../helpers/pdfText'
import { sketchPng } from './fixture'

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

async function downloadPdf(page: Page, buttonName: string) {
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: buttonName }).click()
  const file = await download
  const path = await file.path()
  expect(path, 'the browser should save the PDF').toBeTruthy()
  return { name: file.suggestedFilename(), bytes: new Uint8Array(readFileSync(path as string)) }
}

test('writes a story and exports it as a storybook PDF', async ({ page }) => {
  await page.goto('/')
  await addCharacter(page, 'Zara')

  await page.getByRole('link', { name: 'Stories' }).click()
  await page.getByRole('button', { name: /New story/ }).click()
  await expect(page).toHaveURL(/#\/story\//)

  await page.getByLabel('Story title').fill('Zara and the Moon')
  const storyPage = page.locator('.page-card').first()
  await storyPage.locator('textarea').fill('Zara climbed the hill and froze the river.')
  await storyPage.locator('.cast-chip', { hasText: 'Zara' }).click()

  const { name, bytes } = await downloadPdf(page, 'PDF')

  expect(name).toBe('zara-and-the-moon-mustacreates.pdf')
  expect(Buffer.from(bytes.subarray(0, 5)).toString('latin1')).toBe('%PDF-')

  const doc = await PDFDocument.load(bytes)
  expect(doc.getTitle()).toBe('Zara and the Moon')
  expect(doc.getAuthor()).toBe('Mustaeenah')
  expect(doc.getPageCount(), 'cover, cast, one story page and the back').toBe(4)

  const text = pdfStreamText(bytes)
  expect(text).toContain('Zara and the Moon')
  expect(text).toContain('A story by Mustaeenah')
  expect(text).toContain('The Cast')
  expect(text).toContain('Zara climbed the hill and froze the river.')
  expect(text).toContain('Made in MustaCreates by Mustaeenah')
})

test('publishes a story that still has no pages', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /New story/ }).click()
  await expect(page).toHaveURL(/#\/story\//)

  await page.locator('.page-card').first().getByRole('button', { name: 'Delete page' }).click()

  const { name, bytes } = await downloadPdf(page, 'PDF')
  expect(name).toBe('my-story-mustacreates.pdf')

  const doc = await PDFDocument.load(bytes)
  expect(doc.getPageCount(), 'cover and back only').toBe(2)
  expect(pdfStreamText(bytes)).toContain('Made in MustaCreates by Mustaeenah')
})

test('uses the author name from studio settings on the PDF', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Studio settings' }).click()
  const sheet = page.locator('.sheet')
  await sheet.getByLabel(/Author name/).fill('Amina')
  await sheet.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill('The Ice Bridge')
  await page.locator('.page-card').first().locator('textarea').fill('It was cold.')

  const { bytes } = await downloadPdf(page, 'PDF')
  const doc = await PDFDocument.load(bytes)
  expect(doc.getAuthor()).toBe('Amina')
  expect(pdfStreamText(bytes)).toContain('Made in MustaCreates by Amina')
})
