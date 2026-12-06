import { expect, test, type Page } from '@playwright/test'

// A phone-sized screen whose browser reports touch, so nothing here can
// pass because a mouse was quietly used instead of a finger.
test.use({ viewport: { width: 480, height: 900 }, hasTouch: true })

type Point = { x: number; y: number }
type Box = { x: number; y: number; width: number; height: number }
type Finger = { x: number; y: number; id: number }

async function openSketchPad(page: Page) {
  await page.goto('/')
  await page.getByRole('link', { name: 'Cast' }).click()
  await page.getByRole('button', { name: /New character/ }).click()
  await page.locator('.sheet').getByRole('button', { name: /Draw it/ }).click()
  const pad = page.locator('.sketch-layer')
  await expect(pad).toBeVisible()
  return pad
}

async function canvasBox(page: Page): Promise<Box> {
  const box = await page.locator('canvas.sketch-canvas').boundingBox()
  if (!box) throw new Error('the canvas has no box')
  return box
}

/**
 * Touch through the browser's real input pipeline, the way a fingertip arrives.
 * Synthetic DOM events would skip pointer capture and touch-action handling,
 * which is exactly what this test has to cover.
 */
async function touchDriver(page: Page) {
  const session = await page.context().newCDPSession(page)
  const dispatch = (type: 'touchStart' | 'touchMove' | 'touchEnd', fingers: Finger[]) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: fingers })

  return {
    down: (...fingers: Finger[]) => dispatch('touchStart', fingers),
    slide: (...fingers: Finger[]) => dispatch('touchMove', fingers),
    up: () => dispatch('touchEnd', []),
  }
}

/** Opaque pixels on the pad's canvas within a circle around a screen point. */
async function inkNear(page: Page, box: Box, point: Point, radius = 24): Promise<number> {
  return page.locator('canvas.sketch-canvas').evaluate((element, args) => {
    const canvas = element as HTMLCanvasElement
    const context = canvas.getContext('2d')
    if (!context) return -1
    const x = Math.round(((args.point.x - args.box.x) / args.box.width) * canvas.width)
    const y = Math.round(((args.point.y - args.box.y) / args.box.height) * canvas.height)
    const left = Math.max(0, x - args.radius)
    const top = Math.max(0, y - args.radius)
    const width = Math.min(canvas.width - left, args.radius * 2)
    const height = Math.min(canvas.height - top, args.radius * 2)
    if (width <= 0 || height <= 0) return 0
    const { data } = context.getImageData(left, top, width, height)
    let ink = 0
    for (let index = 3; index < data.length; index += 4) {
      if (data[index] > 10) ink += 1
    }
    return ink
  }, { box, point, radius })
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

    return { type: blob.type, width: canvas.width, height: canvas.height, ink, corner: data[3] }
  })
}

test('a finger draws a sticker and the page does not scroll under it', async ({ page }) => {
  const pad = await openSketchPad(page)
  const save = pad.getByRole('button', { name: 'Use this drawing' })
  await expect(save, 'nothing drawn yet, so saving is off').toBeDisabled()

  const box = await canvasBox(page)
  const scrollBefore = await page.evaluate(() => window.scrollY)
  const line = (fraction: number): Finger => ({
    x: box.x + box.width * (0.15 + 0.7 * fraction),
    y: box.y + box.height / 2,
    id: 1,
  })

  const fingers = await touchDriver(page)
  await fingers.down(line(0))
  for (let step = 1; step <= 12; step += 1) await fingers.slide(line(step / 12))
  await fingers.up()

  await expect(save, 'a touch stroke counts as ink').toBeEnabled()
  expect(await inkNear(page, box, line(0.5)), 'the finger left a line').toBeGreaterThan(100)

  const after = await canvasBox(page)
  expect(after.y, 'the pad did not scroll away under the finger').toBeCloseTo(box.y, 1)
  expect(await page.evaluate(() => window.scrollY), 'the page did not scroll').toBe(scrollBefore)

  await save.click()
  await expect(pad).toHaveCount(0)
  await expect(page.locator('img.sticker-img')).toBeVisible()

  const stats = await stickerStats(page)
  expect(stats.type, 'a drawn sticker is a PNG').toBe('image/png')
  expect(stats.corner, 'the sticker keeps a transparent background').toBe(0)
  expect(stats.ink).toBeGreaterThan(0)
  expect(stats.width, 'the empty area around the line is trimmed').toBeGreaterThan(400)
  expect(stats.width).toBeLessThan(720)
  expect(stats.height, 'a thin finger line stays a thin sticker').toBeLessThan(120)
})

test('a second finger cannot join the stroke or add an undo step', async ({ page }) => {
  const pad = await openSketchPad(page)
  const box = await canvasBox(page)

  // Record every pointer that really lands on the pad.
  await page.locator('canvas.sketch-canvas').evaluate((element) => {
    const log: string[] = []
    ;(window as unknown as { landed: string[] }).landed = log
    element.addEventListener('pointerdown', (event) => {
      log.push((event as PointerEvent).pointerType)
    })
  })

  const fingers = await touchDriver(page)
  const first = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.3, id: 1 }
  const resting = { x: box.x + box.width * 0.2, y: box.y + box.height * 0.75, id: 2 }

  await fingers.down(first)
  await fingers.down(first, resting)
  for (let step = 1; step <= 10; step += 1) {
    await fingers.slide({ ...first, x: first.x + (box.width * 0.6 * step) / 10 }, resting)
  }
  await fingers.up()

  expect(
    await page.evaluate(() => (window as unknown as { landed: string[] }).landed),
    'both fingers really touched the pad',
  ).toEqual(['touch', 'touch'])
  expect(await inkNear(page, box, resting), 'the resting finger drew nothing').toBe(0)

  const middle = { x: first.x + box.width * 0.3, y: first.y }
  expect(await inkNear(page, box, middle), 'the first finger kept drawing').toBeGreaterThan(100)

  await pad.getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => inkNear(page, box, middle), { timeout: 10_000 }).toBe(0)
  await expect(pad.getByRole('button', { name: 'Use this drawing' }), 'one undo undid the whole gesture').toBeDisabled()
})
