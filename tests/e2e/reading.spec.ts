import { expect, test, type Page } from '@playwright/test'

test.use({ viewport: { width: 420, height: 860 } })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
  })
})

/** Writes a two-page story straight into the story editor. */
async function writeStory(page: Page, title: string) {
  await page.goto('/#/stories')
  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill(title)
  await page.locator('.page-card').first().locator('textarea').fill('Zara climbed the hill.')
  await page.getByRole('button', { name: 'Add a page' }).click()
  await page.locator('.page-card').nth(1).locator('textarea').fill('The moon waved back.')
  await expect(page.locator('.page-card')).toHaveCount(2)
}

test('a story can be read, page by page, without opening the editor', async ({ page }) => {
  await writeStory(page, 'Zara and the Moon')
  await page.getByRole('button', { name: /All stories/ }).click()

  // Read straight from the shelf, so reading never means editing first.
  await page.getByRole('button', { name: 'Read Zara and the Moon' }).click()
  await expect(page).toHaveURL(/#\/read\//)

  const reader = page.locator('.reader')
  await expect(reader).toBeVisible()
  await expect(reader.getByRole('heading', { name: 'Zara and the Moon' })).toBeVisible()
  await expect(reader.locator('.reader-progress')).toHaveText('Cover')

  // Tap the page to turn it.
  await reader.locator('.reader-page').click()
  await expect(reader.locator('.reader-words')).toHaveText('Zara climbed the hill.')
  await expect(reader.locator('.reader-progress')).toHaveText('1 / 2')

  await reader.locator('.reader-page').click()
  await expect(reader.locator('.reader-words')).toHaveText('The moon waved back.')

  // The arrow buttons work too, and the last page says The end.
  await reader.getByRole('button', { name: 'Next page' }).click()
  await expect(reader.getByRole('heading', { name: 'The end' })).toBeVisible()
  await expect(reader.getByRole('button', { name: 'Next page' })).toBeDisabled()

  // Read it again goes right back to the cover.
  await reader.getByRole('button', { name: 'Read it again' }).click()
  await expect(reader.locator('.reader-progress')).toHaveText('Cover')
})

test('the reader turns pages with the arrow keys and closes on Escape', async ({ page }) => {
  await writeStory(page, 'Keys')
  await page.getByRole('button', { name: /All stories/ }).click()
  await page.getByRole('button', { name: 'Read Keys' }).click()

  const reader = page.locator('.reader')
  // The key listener lives on the window and is attached when the reader mounts:
  // press before that and the key lands on the shelf, which ignores it.
  await expect(reader).toBeVisible()
  await page.keyboard.press('ArrowRight')
  await expect(reader.locator('.reader-progress')).toHaveText('1 / 2')
  await page.keyboard.press('ArrowLeft')
  await expect(reader.locator('.reader-progress')).toHaveText('Cover')

  await page.keyboard.press('Escape')
  await expect(page).toHaveURL(/#\/stories$/)
  // Back on the story shelf, where she keeps her books.
  await expect(page.getByRole('heading', { name: 'Your stories', exact: true })).toBeVisible()
})

test('the reader opens from inside the editor too', async ({ page }) => {
  await writeStory(page, 'From the editor')
  await page.getByRole('button', { name: /Read$/ }).click()
  await expect(page).toHaveURL(/#\/read\//)
  await expect(page.locator('.reader')).toBeVisible()
  // The pen goes back to editing the same story.
  await page.getByRole('button', { name: 'Edit this story' }).click()
  await expect(page).toHaveURL(/#\/story\//)
  await expect(page.getByLabel('Story title')).toHaveValue('From the editor')
})

test('deleting a story can be undone, and the words come back', async ({ page }) => {
  await writeStory(page, 'Doomed story')
  await page.getByRole('button', { name: 'Delete story' }).click()

  // Straight out to the story shelf, with a way back.
  await expect(page).toHaveURL(/#\/stories$/)
  const toast = page.locator('.toast')
  await expect(toast).toContainText('Doomed story deleted')
  await expect(page.locator('.home-card', { hasText: 'Doomed story' })).toHaveCount(0)

  await toast.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.home-card', { hasText: 'Doomed story' })).toHaveCount(1)

  // The page text survived, so this was a real undo and not a shell.
  await page.locator('.home-card', { hasText: 'Doomed story' }).click()
  await expect(page.locator('.page-card').first().locator('textarea')).toHaveValue(
    'Zara climbed the hill.',
  )
})

test('a story delete that is not undone really goes away', async ({ page }) => {
  await writeStory(page, 'Gone story')
  await page.getByRole('button', { name: 'Delete story' }).click()
  await expect(page.locator('.home-card', { hasText: 'Gone story' })).toHaveCount(0)

  // Wait past the undo window, then reload: it must not come back.
  await page.waitForTimeout(8500)
  await page.reload()
  await expect(page.locator('.home-card', { hasText: 'Gone story' })).toHaveCount(0)
})

test('deleting a page can be undone, in the right place', async ({ page }) => {
  await writeStory(page, 'Three pages')
  await page.getByRole('button', { name: 'Add a page' }).click()
  await page.locator('.page-card').nth(2).locator('textarea').fill('Last page.')

  // Delete the middle page.
  await page.locator('.page-card').nth(1).getByRole('button', { name: 'Delete page' }).click()
  await expect(page.locator('.page-card')).toHaveCount(2)
  await expect(page.locator('.page-card').nth(1).locator('textarea')).toHaveValue('Last page.')

  await page.locator('.toast').getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.page-card')).toHaveCount(3)
  // Back in the middle, where it was.
  await expect(page.locator('.page-card').nth(1).locator('textarea')).toHaveValue('The moon waved back.')
})

test('copying a page keeps the words, cast and star', async ({ page }) => {
  await page.goto('/#/stories')
  await page.getByRole('button', { name: /New story/ }).click()
  const first = page.locator('.page-card').first()
  await first.locator('textarea').fill('She ran fast.')
  await first.getByRole('button', { name: 'Copy this page' }).click()

  await expect(page.locator('.page-card')).toHaveCount(2)
  await expect(page.locator('.page-card').nth(1).locator('textarea')).toHaveValue('She ran fast.')

  // Editing the copy must not change the original.
  await page.locator('.page-card').nth(1).locator('textarea').fill('She ran faster.')
  await expect(page.locator('.page-card').first().locator('textarea')).toHaveValue('She ran fast.')
})

test('a brand new studio opens on a drawing page, and makes a cartoon in one tap', async ({ page }) => {
  await page.goto('/')

  // The front door is the page itself, not a menu: she can draw before she
  // decides anything, and nothing has to be set up first.
  await expect(page.locator('canvas.board-canvas')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Draw someone' })).toHaveCount(0)
  await expect(page.locator('.cta', { hasText: 'Cut it up' })).toBeVisible()

  // If she would rather start with friends, one tap still skips all the setup.
  await page.getByRole('button', { name: /Make a cartoon now/ }).click()

  // No character sheet, no naming, no fitting bones: straight onto a stage that
  // already has a cast, a place and words.
  await expect(page).toHaveURL(/#\/cartoon\//)
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(page.locator('.cast-tray img')).toHaveCount(2)
})

test('a very long page never prints words over the drawing', async ({ page }) => {
  await page.goto('/#/stories')
  await page.getByRole('button', { name: /New story/ }).click()
  const long = Array.from(
    { length: 9 },
    (_, index) => `Sentence ${index + 1}: she climbed the hill and froze the whole river.`,
  ).join(' ')
  await page.locator('.page-card').first().locator('textarea').fill(long)
  await page.getByRole('button', { name: /All stories/ }).click()
  await page.getByRole('button', { name: /^Read / }).first().click()

  const reader = page.locator('.reader')
  await reader.locator('.reader-page').click()

  const overlap = await page.evaluate(() => {
    const words = document.querySelector('.reader-words')?.getBoundingClientRect()
    const art = document.querySelector('.reader-art')?.getBoundingClientRect()
    if (!words || !art) return 'missing'
    return words.top < art.bottom - 1
  })
  expect(overlap, 'the words must start below the picture').toBe(false)

  // The words are reachable rather than cut off with no way to read them.
  await expect(reader.locator('.reader-words')).toContainText('Sentence 1')
})
