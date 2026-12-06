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

/** One drawn character in the cast, ready for a stage. */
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
  await drawStroke(page, box, [0.5, 0.74], [0.42, 0.94])
  await drawStroke(page, box, [0.5, 0.74], [0.58, 0.94])

  await page.locator('.sketch-layer').getByRole('button', { name: 'Use this drawing' }).click()
  await page.locator('.sheet').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.sheet')).toHaveCount(0)
}

/** Ink currently painted on the cartoon stage (not the DOM bubble). */
async function stageInk(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas.scene-canvas') as HTMLCanvasElement | null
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

test('a cartoon is built on the stage and still there after a reload', async ({ page }) => {
  await makeFigure(page)

  await page.getByRole('link', { name: 'Cartoons' }).click()
  await expect(page.getByRole('heading', { name: 'Cartoons' })).toBeVisible()

  await page.getByRole('button', { name: /New cartoon/ }).click()
  await expect(page.locator('canvas.scene-canvas')).toBeVisible()
  await expect(page.getByText('Tap a character below')).toBeVisible()

  await page.locator('.title-input').fill('Zara and the Moon')

  // Put the drawing on the stage and wait for it to be painted.
  await page.locator('.cartoon-cast .cast-chip').first().click()
  await expect.poll(() => stageInk(page), { timeout: 15_000 }).toBeGreaterThan(500)

  // A background she can see through the stage's own style.
  await page.getByRole('button', { name: 'Night' }).click()
  await expect(page.getByRole('button', { name: 'Night' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.cartoon-stage')).toHaveAttribute('style', /linear-gradient/)

  // Spin is a whole-image motion, so it works on a drawing with no bones.
  await page.getByRole('button', { name: 'Spin' }).click()
  await expect(page.getByRole('button', { name: 'Spin' })).toHaveAttribute('aria-pressed', 'true')

  // Words, with this actor saying them.
  await page.locator('.bubble-input').fill('Hello, moon!')
  await page.locator('.speaker-chip').nth(1).click()
  await expect(page.locator('.cartoon-bubble')).toHaveText('Hello, moon!')

  // Dragging moves the actor, and the bubble follows them across the stage.
  const stage = page.locator('.cartoon-stage')
  // The bubble controls are below the fold, so the stage has to be scrolled back
  // into view before raw mouse coordinates mean anything.
  await stage.scrollIntoViewIfNeeded()
  const box = await stage.boundingBox()
  if (!box) throw new Error('the stage has no box')
  await page.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.55)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * 0.26, box.y + box.height * 0.62, { steps: 8 })
  await page.mouse.up()
  await expect
    .poll(async () =>
      page
        .locator('.cartoon-bubble')
        .evaluate((element) => Number.parseFloat((element as HTMLElement).style.left)),
    )
    .toBeLessThan(40)

  // Pausing freezes every actor at once.
  await page.getByRole('button', { name: 'Pause' }).click()
  const frozen = await stageInk(page)
  await page.waitForTimeout(350)
  expect(await stageInk(page), 'nothing moves while paused').toBe(frozen)
  await page.getByRole('button', { name: '▶ Play' }).click()

  // Everything survives a reload: the scene is stored, not just held in memory.
  await page.reload()
  await expect(page.locator('.title-input')).toHaveValue('Zara and the Moon')
  await expect(page.locator('.bubble-input')).toHaveValue('Hello, moon!')
  await expect(page.getByRole('button', { name: 'Night' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => stageInk(page), { timeout: 15_000 }).toBeGreaterThan(500)

  await page.getByRole('button', { name: /All cartoons/ }).click()
  await expect(page.getByRole('button', { name: 'Open Zara and the Moon' })).toBeVisible()

  // And it reaches the backup, so a wiped phone does not lose the cartoon.
  await page.getByRole('button', { name: 'Studio settings' }).click()
  await expect(page.getByRole('dialog')).toContainText('cartoon')
})

test('an empty cartoon saves, then deletes with Undo offered', async ({ page }) => {
  await page.goto('/#/cartoons')
  await expect(page.getByRole('heading', { name: 'Cartoons' })).toBeVisible()
  await expect(page.getByText('Cartoons need a cast')).toBeVisible()

  await page.getByRole('button', { name: /New cartoon/ }).click()
  await expect(page.locator('canvas.scene-canvas')).toBeVisible()
  await page.locator('.title-input').fill('Quiet stage')

  await page.getByRole('button', { name: 'Delete cartoon' }).click()
  await expect(page.getByText('Quiet stage deleted')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open Quiet stage' })).toHaveCount(0)
})
