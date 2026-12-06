import { expect, test, type Page } from '@playwright/test'

// A small phone screen, the way she will actually use it.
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

/** Draws a simple figure and saves it as a character. */
async function makeFigure(page: Page) {
  await page.goto('/')
  await page.getByRole('link', { name: 'Cast' }).click()
  await page.getByRole('button', { name: /New character/ }).click()
  await page.locator('.sheet').getByRole('button', { name: /Draw it/ }).click()

  const canvas = page.locator('canvas.sketch-canvas')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('the sketch canvas has no box')

  await drawStroke(page, box, [0.5, 0.16], [0.5, 0.74]) // head to hips
  await drawStroke(page, box, [0.34, 0.34], [0.66, 0.34]) // shoulders
  await drawStroke(page, box, [0.34, 0.34], [0.3, 0.56]) // left arm
  await drawStroke(page, box, [0.66, 0.34], [0.7, 0.56]) // right arm
  await drawStroke(page, box, [0.5, 0.74], [0.4, 0.94]) // left leg
  await drawStroke(page, box, [0.5, 0.74], [0.6, 0.94]) // right leg

  await page.locator('.sketch-layer').getByRole('button', { name: 'Use this drawing' }).click()
  await expect(page.locator('img.sticker-img')).toBeVisible()
  await page.locator('.sheet').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.sheet')).toHaveCount(0)
}

/** Ink currently on the animation stage. */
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

/** The top edge of the drawing, sampled over about a second of animation. */
async function topEdgeSamples(page: Page): Promise<number[]> {
  return page.evaluate(async () => {
    const canvas = document.querySelector('canvas.anim-canvas') as HTMLCanvasElement | null
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return []
    const tops: number[] = []
    for (let sample = 0; sample < 14; sample += 1) {
      await new Promise((resolve) => setTimeout(resolve, 90))
      const { data } = context.getImageData(0, 0, canvas.width, canvas.height)
      let top = -1
      for (let y = 0; y < canvas.height && top < 0; y += 1) {
        for (let x = 0; x < canvas.width; x += 1) {
          if (data[(y * canvas.width + x) * 4 + 3] > 20) {
            top = y
            break
          }
        }
      }
      tops.push(top)
    }
    return tops
  })
}

test('the drawing gets bones and jumps when she says jump', async ({ page }) => {
  await makeFigure(page)

  await page.getByRole('link', { name: 'Animate' }).click()
  const stage = page.locator('canvas.anim-canvas')
  await expect(stage).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Make it move' })).toBeVisible()

  // The stage is really drawing the character, not just an empty square.
  await expect.poll(() => stageInk(page), { timeout: 15_000 }).toBeGreaterThan(2_000)

  // Bones start on, so the skeleton is visible over the drawing.
  const bones = page.getByRole('button', { name: 'Bones', exact: true })
  await expect(bones).toHaveAttribute('aria-pressed', 'true')
  const withBones = await stageInk(page)
  await bones.click()
  await expect
    .poll(async () => withBones - (await stageInk(page)), { timeout: 5_000 })
    .toBeGreaterThan(100)
  await bones.click()

  // Jump: the whole drawing has to leave the ground and come back.
  await page.getByRole('button', { name: 'Jump' }).click()
  await expect(page.getByRole('button', { name: 'Jump' })).toHaveAttribute('aria-pressed', 'true')
  const tops = await topEdgeSamples(page)
  expect(tops.every((top) => top >= 0), 'the drawing stayed on the stage').toBe(true)
  expect(Math.max(...tops) - Math.min(...tops), 'the figure leaps up and down').toBeGreaterThan(20)

  // Walk and dance are wired to the same stage.
  await page.getByRole('button', { name: 'Walk' }).click()
  await page.getByRole('button', { name: 'Dance' }).click()
  await expect(page.getByRole('button', { name: 'Dance' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => stageInk(page), { timeout: 5_000 }).toBeGreaterThan(2_000)

  // Pause freezes it.
  await page.getByRole('button', { name: 'Pause' }).click()
  const frozen = await stageInk(page)
  await page.waitForTimeout(350)
  expect(await stageInk(page), 'nothing moves while paused').toBe(frozen)

  await page.getByRole('button', { name: 'Play' }).click()
})

test('the animate screen asks for a character before showing a stage', async ({ page }) => {
  await page.goto('/#/animate')
  await expect(page.getByRole('heading', { name: 'Make it move' })).toBeVisible()
  await expect(page.locator('canvas.anim-canvas')).toHaveCount(0)
  await page.getByRole('link', { name: 'Make a character' }).click()
  await expect(page.getByRole('button', { name: /New character/ })).toBeVisible()
})
