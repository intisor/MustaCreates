import { expect, test, type Locator, type Page } from '@playwright/test'

// A small phone screen, the way she will actually use it.
test.use({ viewport: { width: 480, height: 900 } })

async function openSketchPad(page: Page) {
  await page.goto('/')
  await page.getByRole('link', { name: 'Cast' }).click()
  await page.getByRole('button', { name: /New character/ }).click()
  await page.locator('.sheet').getByRole('button', { name: /Draw it/ }).click()
  const pad = page.locator('.sketch-layer')
  await expect(pad).toBeVisible()
  return pad
}

/** Draws a horizontal line across the middle of the canvas with real mouse input. */
async function drawLine(page: Page) {
  const canvas = page.locator('canvas.sketch-canvas')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('canvas has no box')

  const y = box.y + box.height / 2
  await page.mouse.move(box.x + box.width * 0.15, y)
  await page.mouse.down()
  for (let step = 1; step <= 12; step += 1) {
    await page.mouse.move(box.x + box.width * (0.15 + 0.7 * (step / 12)), y)
  }
  await page.mouse.up()
}

/** Opaque-ish pixels currently on the pad's canvas. */
async function inkCount(canvas: Locator): Promise<number> {
  return canvas.evaluate((element) => {
    const surface = element as HTMLCanvasElement
    const context = surface.getContext('2d')
    if (!context) return 0
    const { data } = context.getImageData(0, 0, surface.width, surface.height)
    let ink = 0
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] > 10) ink += 1
    }
    return ink
  })
}

/** Reads the sticker the sheet is previewing. */
async function stickerStats(page: Page) {
  return page.locator('img.sticker-img').evaluate(async (element) => {
    const blob = await (await fetch((element as HTMLImageElement).src)).blob()
    const bitmap = await createImageBitmap(blob)
    const canvas = document.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    const context = canvas.getContext('2d')
    if (!context) throw new Error('no canvas')
    context.drawImage(bitmap, 0, 0)
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height)

    let ink = 0
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] > 10) ink += 1
    }

    return {
      type: blob.type,
      width: canvas.width,
      height: canvas.height,
      ink,
      total: canvas.width * canvas.height,
      corner: data[3],
    }
  })
}

test('draws a sticker without a photo', async ({ page }) => {
  const pad = await openSketchPad(page)
  const save = pad.getByRole('button', { name: 'Use this drawing' })
  await expect(save, 'nothing drawn yet, so saving is off').toBeDisabled()

  await drawLine(page)
  await expect(save).toBeEnabled()
  await save.click()
  await expect(pad).toHaveCount(0)

  const image = page.locator('img.sticker-img')
  await expect(image).toBeVisible()

  const stats = await stickerStats(page)
  expect(stats.type, 'a drawing is stored as a PNG').toBe('image/png')
  expect(stats.corner, 'the canvas is transparent, not white paper').toBe(0)
  expect(stats.ink).toBeGreaterThan(0)
  expect(stats.width, 'empty space around the line is trimmed').toBeLessThan(720)
  expect(stats.width).toBeGreaterThan(400)
  expect(stats.height, 'a thin line stays a thin sticker').toBeLessThan(120)
  expect(stats.ink / stats.total, 'most of the sticker is transparent').toBeLessThan(0.9)

  // A drawing is already transparent, so there is no paper to cut out.
  await expect(page.locator('.sheet input[type="range"]')).toHaveCount(0)
})

test('undo and the eraser both take ink away', async ({ page }) => {
  const pad = await openSketchPad(page)
  const canvas = page.locator('canvas.sketch-canvas')
  const save = pad.getByRole('button', { name: 'Use this drawing' })

  await drawLine(page)
  const thin = await inkCount(canvas)
  expect(thin).toBeGreaterThan(0)

  await pad.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => inkCount(canvas), { timeout: 10_000 }).toBe(0)
  await expect(save).toBeDisabled()

  await pad.getByRole('button', { name: 'Pen size thick' }).click()
  await drawLine(page)
  const thick = await inkCount(canvas)
  expect(thick).toBeGreaterThan(thin)

  await pad.getByRole('button', { name: 'Eraser' }).click()
  await drawLine(page)
  await expect.poll(() => inkCount(canvas), { timeout: 10_000 }).toBeLessThan(thick * 0.25)

  await pad.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => inkCount(canvas), { timeout: 10_000 }).toBeGreaterThan(thick * 0.75)
  await expect(save).toBeEnabled()
})
