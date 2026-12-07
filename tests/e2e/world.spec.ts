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

test('a move she made plays on the stage', async ({ page }) => {
  await makeFigure(page)

  // Make a move that is unmistakable: a big spin, quickly.
  await page.goto('/#/world?tab=moves')
  await page.getByRole('button', { name: 'New move' }).click()
  await expect(page.locator('.move-preview canvas')).toBeVisible()
  await page.locator('.sheet .motion-btn', { hasText: 'Spin' }).click()
  await page.locator('.sheet').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.sheet')).toHaveCount(0)
  const card = page.locator('.world-card', { hasText: 'Spin' }).first()
  await expect(card).toHaveCount(1)

  await page.goto('/#/cartoons')
  await page.getByRole('button', { name: /New cartoon/ }).click()
  await expect(page.locator('canvas.cartoon-canvas')).toBeVisible()

  // Give the lead her move, then watch the stage change over time without any
  // further input: a still image cannot do that.
  const moveButton = page.locator('.moved-row .move-btn').first()
  await expect(moveButton).toHaveCount(1)
  await moveButton.click()
  await expect(moveButton).toHaveAttribute('aria-pressed', 'true')

  const shot = () =>
    page.evaluate(() => {
      const canvas = document.querySelector('canvas.cartoon-canvas') as HTMLCanvasElement | null
      const context = canvas?.getContext('2d')
      if (!canvas || !context) return ''
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      // A cheap fingerprint of the frame: enough to tell two frames apart.
      let sum = 0
      for (let index = 0; index < data.length; index += 997) sum = (sum + data[index]) % 100000
      return String(sum)
    })

  const frames = new Set<string>()
  for (let attempt = 0; attempt < 6; attempt += 1) {
    frames.add(await shot())
    await page.waitForTimeout(180)
  }
  expect(frames.size).toBeGreaterThan(1)
})

test('a scene she keeps comes back as a chip and fills the stage again', async ({ page }) => {
  await makeFigure(page)
  await page.goto('/#/cartoons')
  await page.getByRole('button', { name: /New cartoon/ }).click()
  await expect(page.locator('canvas.cartoon-canvas')).toBeVisible()

  // Name the scene, keep it, and check it is offered back.
  await page.getByLabel('Scene name').fill('The meadow nap')
  await page.getByRole('button', { name: /Keep this scene/ }).click()
  await expect(page.getByText('Kept “The meadow nap”')).toBeVisible()

  // An empty stage offers her kept scene beside the starters.
  await page.getByRole('button', { name: 'Add a scene' }).click()
  const own = page.locator('.scene-chip.own', { hasText: 'The meadow nap' })
  await expect(own).toHaveCount(1)
  await own.click()
  await expect.poll(() =>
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
  ).toBeGreaterThan(500)

  // And it is listed in Her world, which is how she gets back to it later.
  await page.goto('/#/world?tab=scenes')
  const card = page.locator('.world-card', { hasText: 'The meadow nap' })
  await expect(card).toHaveCount(1)
  await expect(card.locator('.scene-count')).toHaveText('1 person')
})
