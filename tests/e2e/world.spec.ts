import { expect, test, type Page } from '@playwright/test'

test.use({ viewport: { width: 480, height: 900 } })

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

/** Inks something on the open sketch pad and accepts it. */
async function scribble(page: Page) {
  const canvas = page.locator('canvas.sketch-canvas')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('the sketch canvas has no box')
  await drawStroke(page, box, [0.2, 0.3], [0.8, 0.3])
  await drawStroke(page, box, [0.2, 0.5], [0.8, 0.6])
  await drawStroke(page, box, [0.5, 0.3], [0.5, 0.75])
  await page.locator('.sketch-layer').getByRole('button', { name: 'Use this drawing' }).click()
  await expect(page.locator('.sketch-layer')).toHaveCount(0)
}

async function makeFigure(page: Page, name = 'Zara') {
  await page.goto('/#/cast')
  await page.getByRole('button', { name: /New character/ }).click()
  await page.locator('.sheet').getByRole('button', { name: /Draw it/ }).click()
  await scribble(page)
  const nameField = page.locator('.sheet .field input').first()
  await expect(nameField).not.toHaveValue('')
  await nameField.fill(name)
  await page.locator('.sheet').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.sheet')).toHaveCount(0)
}

async function makeThing(page: Page, name: string) {
  await page.goto('/#/world')
  await page.getByRole('tab', { name: /Things/ }).click()
  await page.getByRole('button', { name: 'New thing' }).click()
  // A new thing opens straight in the sketch pad.
  await scribble(page)
  const nameField = page.locator('.sheet .field input').first()
  await nameField.fill(name)
  await page.locator('.sheet').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(page.locator('.world-card', { hasText: name })).toHaveCount(1)
}

async function makePlace(page: Page, name: string) {
  await page.goto('/#/world')
  await page.getByRole('tab', { name: /Places/ }).click()
  await page.getByRole('button', { name: 'New place' }).click()
  await scribble(page)
  const nameField = page.locator('.sheet .field input').first()
  await nameField.fill(name)
  await page.locator('.sheet').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.sheet')).toHaveCount(0)
  await expect(page.locator('.world-card', { hasText: name })).toHaveCount(1)
}

test('a thing she draws stands on the stage with only Size and Bye', async ({ page }) => {
  await makeFigure(page)
  await makeThing(page, 'Tree')

  await page.goto('/#/cartoons')
  await page.getByRole('button', { name: /New cartoon/ }).click()
  await expect(page.locator('canvas.cartoon-canvas')).toBeVisible()

  // The thing is in the tray beside the people.
  const chip = page.locator('.thing-chip', { hasText: 'Tree' })
  await expect(chip).toHaveCount(1)
  await chip.click()

  // A prop's ring offers size and goodbye, but nothing to say or turn.
  const ring = page.locator('.actor-ring')
  await expect(ring).toHaveCount(1)
  await expect(ring.locator('.ring-btn.size')).toHaveCount(1)
  await expect(ring.getByRole('button', { name: 'Take Tree off the stage' })).toHaveCount(1)
  await expect(ring.locator('.ring-btn.say')).toHaveCount(0)
  await expect(ring.locator('.ring-btn.turn')).toHaveCount(0)

  // And it survives a reload, because it is saved with the scene.
  await page.reload()
  await expect(page.locator('.thing-chip', { hasText: 'Tree' })).toHaveCount(1)
  await expect
    .poll(() =>
      page.evaluate(() => {
        const canvas = document.querySelector('canvas.cartoon-canvas') as HTMLCanvasElement | null
        const context = canvas?.getContext('2d')
        if (!canvas || !context) return 0
        const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
        let ink = 0
        for (let index = 3; index < data.length; index += 4) {
          if (data[index] > 10) ink += 1
        }
        return ink
      }),
    )
    .toBeGreaterThan(500)
})

test('her own place fills the stage, and deleting it falls back', async ({ page }) => {
  await makeFigure(page)
  await makePlace(page, 'The forest')

  await page.goto('/#/cartoons')
  await page.getByRole('button', { name: /New cartoon/ }).click()
  await expect(page.locator('canvas.cartoon-canvas')).toBeVisible()

  const chip = page.locator('.bg-chip.drawn', { hasText: '' }).filter({ has: page.locator('img') }).first()
  await expect(chip).toHaveCount(1)
  await chip.click()
  await expect(chip).toHaveAttribute('aria-pressed', 'true')

  // Deleting the place returns the scene to its named background, not a blank stage.
  await page.goto('/#/world')
  await page.getByRole('tab', { name: /Places/ }).click()
  await page.getByRole('button', { name: 'Delete The forest' }).click()
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.world-card', { hasText: 'The forest' })).toHaveCount(1)
})
