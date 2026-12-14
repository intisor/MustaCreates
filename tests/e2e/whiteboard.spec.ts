import { expect, test, type Page } from '@playwright/test'

/**
 * The drawing table.
 *
 * These tests draw with real pointer input on the real canvas, because the whole
 * point of the table is that a messy page of separate scribbles comes back as
 * separate things — that only holds if the pixels are actually there.
 */

// The point of the table is that the whole wide page is usable at once, so these
// tests give it a window tall enough to show the bottom edge. A phone scrolls to
// it; a test has to ask for the room.
test.use({ viewport: { width: 1280, height: 900 } })

/** A stroke on the page canvas, given in fractions of the page's own size. */
async function stroke(page: Page, from: [number, number], to: [number, number]) {
  const canvas = page.locator('canvas.board-canvas')
  const box = await canvas.boundingBox()
  if (!box) throw new Error('the drawing page is not on screen')
  const at = (point: [number, number]) => ({
    x: box.x + box.width * point[0],
    y: box.y + box.height * point[1],
  })
  const start = at(from)
  const end = at(to)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  // Several steps, like a hand moving, so the line is continuous.
  await page.mouse.move(end.x, end.y, { steps: 12 })
  await page.mouse.up()
}

test('a page of separate drawings comes back as separate things', async ({ page }) => {
  await page.goto('/')

  const canvas = page.locator('canvas.board-canvas')
  await expect(canvas).toBeVisible()
  await expect(page.getByText('Dump it all here')).toBeVisible()

  // A person: tall and thin, standing on the left.
  await stroke(page, [0.23, 0.12], [0.23, 0.78])
  // A dog: long and low, to the right, with a gap so it stays its own drawing.
  await stroke(page, [0.43, 0.74], [0.73, 0.74])
  // A hill along the bottom, the way she would draw ground under everything.
  await stroke(page, [0.04, 0.96], [0.96, 0.96])

  await expect(page.getByText('Dump it all here')).toHaveCount(0)
  await page.getByRole('button', { name: /Cut it up/ }).click()

  const cards = page.locator('.board-card')
  await expect(cards).toHaveCount(3)
  await expect(page.getByRole('heading', { name: /I found 3 things/ })).toBeVisible()

  // The guesses are shape facts she can read, and can overrule with one tap.
  const kinds = await page.locator('.board-kind').allTextContents()
  expect(kinds.join(' ')).toMatch(/Person/)
  expect(kinds.join(' ')).toMatch(/Animal/)
  expect(kinds.join(' ')).toMatch(/Place/)

  // A wrong guess costs one tap and nothing else: the animal becomes a thing,
  // and its name follows the new kind until she types her own.
  const animal = page.locator('.board-card', {
    has: page.locator('.board-kind', { hasText: 'Animal' }),
  })
  await animal.locator('.board-kind').click()
  await expect(page.locator('.board-kind', { hasText: 'Animal' })).toHaveCount(0)
  const thing = page.locator('.board-card', { has: page.locator('.board-kind', { hasText: 'Thing' }) })
  await expect(thing).toHaveCount(1)
  await expect(thing.locator('.board-name')).toHaveValue('Thing')
})

test('kept drawings become people, animals and places she can use', async ({ page }) => {
  await page.goto('/')

  await stroke(page, [0.23, 0.12], [0.23, 0.78])
  await stroke(page, [0.43, 0.74], [0.73, 0.74])
  await stroke(page, [0.04, 0.96], [0.96, 0.96])

  await page.getByRole('button', { name: /Cut it up/ }).click()
  await page.getByRole('button', { name: /Keep them all/ }).click()

  await expect(page.getByRole('heading', { name: '3 things saved' })).toBeVisible()

  await page.goto('/#/things')
  const people = page.locator('#things-people').locator('xpath=ancestor::section[1]')
  const objects = page.locator('#things-objects').locator('xpath=ancestor::section[1]')
  const places = page.locator('#things-places').locator('xpath=ancestor::section[1]')

  // The person and the dog are both characters: a dog keeps its AI skeleton and
  // can walk on a stage, so it is not filed away as a thing that stands still.
  await expect(people.locator('.things-count')).toHaveText('2')
  await expect(objects.locator('.things-count')).toHaveText('0')
  await expect(places.locator('.things-count')).toHaveText('1')
  await expect(people.locator('.thing-name', { hasText: /^Person$/ })).toBeVisible()
  await expect(people.locator('.thing-name', { hasText: /^Animal$/ })).toBeVisible()
})

test('the page survives leaving and coming back, so a stray tap loses nothing', async ({ page }) => {
  await page.goto('/')
  await stroke(page, [0.2, 0.2], [0.5, 0.6])

  // Go somewhere else in the app and return: the drawing is still on the page.
  await page.goto('/#/cartoons')
  await page.goto('/')
  await expect(page.locator('canvas.board-canvas')).toBeVisible()

  const inked = await page.evaluate(() => {
    const canvas = document.querySelector('canvas.board-canvas') as HTMLCanvasElement | null
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return -1
    const data = context.getImageData(0, 0, canvas.width, canvas.height).data
    let count = 0
    for (let index = 3; index < data.length; index += 4) if (data[index] > 20) count += 1
    return count
  })
  expect(inked).toBeGreaterThan(200)
})

test('everything she might need is one tap from the page, including settings', async ({ page }) => {
  await page.goto('/')

  // The page replaces the app shell, so the header has to carry the doors itself.
  await page.getByRole('button', { name: 'Settings' }).click()
  const sheet = page.locator('.sheet')
  await expect(sheet).toBeVisible()
  await expect(sheet.getByLabel(/Your name/)).toBeVisible()
  await expect(sheet.getByText('Save a copy of everything')).toBeVisible()
  await sheet.getByRole('button', { name: 'Close' }).click()
  await expect(sheet).toHaveCount(0)

  await page.getByRole('button', { name: 'Cartoons' }).click()
  await expect(page).toHaveURL(/#\/cartoons/)

  // And a phone-width header still shows every icon.
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/')
  // Stories left this row when the page was trimmed down; the doors that are
  // still here must all fit on a phone held sideways.
  for (const name of ['Cartoons', 'Things you made', 'Settings']) {
    await expect(page.getByRole('button', { name })).toBeVisible()
  }
})

test('the table leads straight into a cartoon without any of that being required', async ({ page }) => {
  await page.goto('/')

  // Drawing is offered first, but never demanded: the shortcut is on the same page.
  await page.getByRole('button', { name: /Make a cartoon now/ }).click()
  await expect(page).toHaveURL(/#\/cartoon\//)
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(page.locator('.cast-tray img')).toHaveCount(2)

  // And "All cartoons" comes back to her cartoons, not to a dead end.
  await page.getByRole('button', { name: /All cartoons/ }).click()
  await expect(page).toHaveURL(/#\/cartoons/)
})
