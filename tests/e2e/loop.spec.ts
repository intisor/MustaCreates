import { expect, test, type Page } from '@playwright/test'

// A small phone screen, the way she will actually use it.
test.use({ viewport: { width: 480, height: 900 } })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
  })
})

async function drawStroke(
  page: Page,
  box: { x: number; y: number; width: number; height: number },
  from: [number, number],
  to: [number, number],
) {
  await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1])
  await page.mouse.down()
  for (let step = 1; step <= 10; step += 1) {
    const mix = step / 10
    await page.mouse.move(
      box.x + box.width * (from[0] + (to[0] - from[0]) * mix),
      box.y + box.height * (from[1] + (to[1] - from[1]) * mix),
    )
  }
  await page.mouse.up()
}

/** Draws a figure with a head, shoulders and two legs, then saves it. */
async function makeFigure(page: Page) {
  await page.goto('/')
  await page.getByRole('link', { name: 'Cast' }).click()
  await page.getByRole('button', { name: /New character/ }).click()
  await page.locator('.sheet').getByRole('button', { name: /Draw it/ }).click()

  const canvas = page.locator('canvas.sketch-canvas')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('the sketch canvas has no box')

  await drawStroke(page, box, [0.5, 0.16], [0.5, 0.74])
  await drawStroke(page, box, [0.34, 0.34], [0.66, 0.34])
  await drawStroke(page, box, [0.34, 0.34], [0.3, 0.56])
  await drawStroke(page, box, [0.66, 0.34], [0.7, 0.56])
  await drawStroke(page, box, [0.5, 0.74], [0.4, 0.94])
  await drawStroke(page, box, [0.5, 0.74], [0.6, 0.94])

  await page.locator('.sketch-layer').getByRole('button', { name: 'Use this drawing' }).click()
  await expect(page.locator('img.sticker-img')).toBeVisible()
  await page.locator('.sheet').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.sheet')).toHaveCount(0)
}

async function stageInk(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas.anim-canvas') as HTMLCanvasElement | null
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return 0
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
    let ink = 0
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] > 10) ink += 1
    }
    return ink
  })
}

test('a drawing with no saved bones is fitted automatically, and can be re-fitted in one tap', async ({
  page,
}) => {
  await makeFigure(page)
  await page.getByRole('link', { name: 'Animate' }).click()
  const stage = page.locator('canvas.anim-canvas')
  await expect(stage).toBeVisible()

  // Whole-image motions are always offered.
  await expect(page.getByRole('group', { name: 'Whole-image motions' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Bob/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Bob/ })).toHaveAttribute('aria-pressed', 'true')

  // A drawn figure is measured on open and gets bones with no extra tap.
  await expect(page.getByRole('button', { name: 'Reset bones' })).toBeVisible({ timeout: 15_000 })
  await expect.poll(() => stageInk(page), { timeout: 15_000 }).toBeGreaterThan(2_000)

  // The bones are a guess, so re-fitting is always one tap away and honest.
  await page.getByRole('button', { name: 'Fit bones', exact: true }).click()
  await expect(page.getByText(/Bones fitted/)).toBeVisible({ timeout: 15_000 })

  // Walk uses the fitted skeleton, and survives a reload once saved.
  await page.getByRole('button', { name: /^Walk/ }).click()
  await expect(page.getByRole('button', { name: /^Walk/ })).toHaveAttribute('aria-pressed', 'true')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Reset bones' })).toBeVisible({ timeout: 15_000 })
})

test('saving a pose puts it into a story page and the PDF', async ({ page }) => {
  await makeFigure(page)
  await page.getByRole('link', { name: 'Animate' }).click()
  await expect.poll(() => stageInk(page), { timeout: 15_000 }).toBeGreaterThan(2_000)

  await page.getByRole('button', { name: /Save this pose for a story/ }).click()
  await expect(page.locator('.toast')).toHaveText('Pose saved for your stories', { timeout: 15_000 })

  // The saved pose replaces the drawing in the cast grid.
  await page.getByRole('link', { name: 'Cast' }).click()
  const card = page.locator('.cast-card').first()
  await expect(card.locator('img')).toHaveAttribute('src', /blob:/)

  // And a story page can now use the character.
  await page.getByRole('link', { name: 'Stories' }).click()
  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill('The Hop')
  const storyPage = page.locator('.page-card').first()
  await storyPage.locator('textarea').fill('She hopped over the moon.')
  await storyPage.locator('.cast-chip').first().click()

  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'PDF' }).click()
  const file = await download
  expect(file.suggestedFilename()).toBe('the-hop-mustacreates.pdf')
})

test('a shape with no body only gets whole-image motions', async ({ page }) => {
  // A wide flat blob: a cape, a crown, a puddle. No head, no legs.
  await page.goto('/')
  await page.getByRole('link', { name: 'Cast' }).click()
  await page.getByRole('button', { name: /New character/ }).click()
  await page.locator('.sheet').getByRole('button', { name: /Draw it/ }).click()
  const canvas = page.locator('canvas.sketch-canvas')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('the sketch canvas has no box')
  for (let row = 0; row < 3; row += 1) {
    await drawStroke(page, box, [0.12, 0.42 + row * 0.06], [0.88, 0.42 + row * 0.06])
  }
  await page.locator('.sketch-layer').getByRole('button', { name: 'Use this drawing' }).click()
  await expect(page.locator('img.sticker-img')).toBeVisible()
  await page.locator('.sheet').getByRole('button', { name: 'Save' }).click()

  await page.getByRole('link', { name: 'Animate' }).click()
  await expect(page.locator('canvas.anim-canvas')).toBeVisible()
  await expect(page.getByRole('group', { name: 'Whole-image motions' })).toBeVisible()

  // The blob is not treated as a figure: no bone controls appear.
  await expect(page.getByRole('button', { name: 'Reset bones' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Idle/ })).toHaveCount(0)

  // But it can still bob, spin and save a pose like anything else.
  await page.getByRole('button', { name: /^Spin/ }).click()
  await expect(page.getByRole('button', { name: /^Spin/ })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: /Save this pose for a story/ }).click()
  await expect(page.locator('.toast')).toHaveText('Pose saved for your stories', { timeout: 15_000 })
})

test('a new character gets a friendly name without typing one', async ({ page }) => {
  await page.goto('/#/cast')
  await page.getByRole('button', { name: /New character/ }).click()
  const sheet = page.locator('.sheet')
  await expect(sheet.getByLabel('Name')).toHaveValue('')

  // The extra fields start folded away, so it is tap-save, not fill-a-form.
  await expect(sheet.getByLabel('Age')).toHaveCount(0)
  await sheet.getByRole('button', { name: /More about her/ }).click()
  await expect(sheet.getByLabel('Age')).toBeVisible()
  await sheet.getByRole('button', { name: /Hide the extra details/ }).click()
  await expect(sheet.getByLabel('Age')).toHaveCount(0)

  // Saving with no name still produces a named character, never "Unnamed".
  await sheet.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.cast-card')).toHaveCount(2)
  await expect(page.locator('.cast-card strong').first()).not.toHaveText('Unnamed')
})
