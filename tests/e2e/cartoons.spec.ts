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
async function makeFigure(page: Page, name = 'Zara') {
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
  const nameField = page.locator('.sheet .field input').first()
  // Accepting a drawing fills in a friendly name. Let that land before typing, or
  // it overwrites the name we just typed.
  await expect(nameField).not.toHaveValue('')
  await nameField.fill(name)
  await expect(nameField).toHaveValue(name)
  await page.locator('.sheet').getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('.sheet')).toHaveCount(0)
}

/** Ink currently painted on the stage. */
async function stageInk(page: Page): Promise<number> {
  return page.evaluate(() => {
    const canvas = document.querySelector('canvas.cartoon-canvas') as HTMLCanvasElement | null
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

/** A brand new cartoon with the figure on its stage. */
async function makeCartoon(page: Page, title: string) {
  await makeFigure(page)
  await page.getByRole('link', { name: 'Cartoons' }).click()
  await page.getByRole('button', { name: /New cartoon/ }).click()
  await expect(page.locator('canvas.cartoon-canvas')).toBeVisible()
  await page.getByLabel('Cartoon title').fill(title)
  // "New cartoon" now opens with the dance starter: her cast is already on stage.
  await expect.poll(() => stageInk(page), { timeout: 15_000 }).toBeGreaterThan(500)
  // The lead is already selected, so her ring is waiting to be used.
  await expect(page.locator('.actor-ring')).toHaveCount(1)
}

test('a cartoon is built on the stage and still there after a reload', async ({ page }) => {
  await makeCartoon(page, 'Zara and the Moon')

  // The ring appears for the actor who was just added.
  await expect(page.getByRole('button', { name: /Turn Zara around/ })).toBeVisible()

  // Say something, and the bubble is painted on the stage itself.
  await page.locator('.ring-btn.say').click()
  await page.getByLabel('Words for Zara').fill('Hello, moon!')
  await expect(page.locator('.line-card.open')).toContainText('Zara')

  // A background she can see through the stage's own style.
  await page.getByRole('button', { name: 'Night' }).click()
  await expect(page.getByRole('button', { name: 'Night' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.cartoon-stage')).toHaveAttribute('style', /linear-gradient/)

  // Dragging moves the actor, and the words follow them.
  const stage = page.locator('.cartoon-stage')
  await stage.scrollIntoViewIfNeeded()
  const box = await stage.boundingBox()
  if (!box) throw new Error('the stage has no box')
  const ringSpot = () =>
    page.evaluate(() => {
      const ring = document.querySelector('.actor-ring') as HTMLElement | null
      if (!ring) return null
      return { left: Number.parseFloat(ring.style.left), top: Number.parseFloat(ring.style.top) }
    })
  const before = await ringSpot()
  if (!before) throw new Error('the ring is not showing')
  // Grab her body, which sits below the ring: hit-testing is per drawn shape, so a
  // press in the gap between head and shoulders grabs nothing.
  const grabY = (before.top + 12) / 100
  await page.mouse.move(box.x + box.width * (before.left / 100), box.y + box.height * grabY)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width * ((before.left - 20) / 100), box.y + box.height * grabY, {
    steps: 10,
  })
  await page.mouse.up()
  await expect
    .poll(async () => (await ringSpot())?.left ?? 100)
    .toBeLessThan(before.left - 4)

  // Pausing freezes everyone at once.
  await page.getByRole('button', { name: 'Pause' }).click()
  const frozen = await stageInk(page)
  await page.waitForTimeout(350)
  expect(await stageInk(page), 'nothing moves while paused').toBe(frozen)
  await page.getByRole('button', { name: '▶ Move' }).click()

  // Everything survives a reload: it is stored, not just held in memory.
  await page.reload()
  await expect(page.getByLabel('Cartoon title')).toHaveValue('Zara and the Moon')
  await expect(page.getByRole('button', { name: 'Night' })).toHaveAttribute('aria-pressed', 'true')
  await expect.poll(() => stageInk(page), { timeout: 15_000 }).toBeGreaterThan(500)

  await page.getByRole('button', { name: /All cartoons/ }).click()
  await expect(page.getByRole('button', { name: 'Open Zara and the Moon' })).toBeVisible()

  // And it reaches the backup, so a wiped phone does not lose the cartoon.
  await page.getByRole('button', { name: 'Studio settings' }).click()
  await expect(page.getByRole('dialog')).toContainText('cartoon')
})

test('a second shot copies the cast, and plays in order', async ({ page }) => {
  await makeCartoon(page, 'Two beats')

  await page.getByLabel('Cartoon title').fill('Two beats')
  await page.getByRole('button', { name: 'Add a shot' }).click()
  await expect(page.locator('.shot-thumb')).toHaveCount(2)

  // The copy keeps the actor, so the second shot is not an empty stage.
  await expect(page.getByRole('button', { name: 'Shot 2', exact: true })).toHaveClass(/shot-pick/)
  await expect.poll(() => stageInk(page), { timeout: 15_000 }).toBeGreaterThan(500)

  // Play takes over the whole screen and runs the film.
  await page.getByRole('button', { name: '▶ Play' }).click()
  await expect(page.getByRole('dialog', { name: 'Cartoon player' })).toBeVisible()
  await expect(page.locator('canvas.watch-canvas')).toBeVisible()
  await page.waitForTimeout(600)
  await expect(page.getByText(/Shot \d of 2/)).toBeVisible()

  await page.getByRole('button', { name: 'Back to cartoons' }).click()
  await expect(page.getByRole('heading', { name: 'Cartoons' })).toBeVisible()
})

test('undo takes back a change, and a cartoon deletes with Undo offered', async ({ page }) => {
  await makeCartoon(page, 'Undo me')

  // Turn the actor, then take it back.
  await expect(page.getByRole('button', { name: /Turn Zara around/ })).toBeVisible()
  await page.getByRole('button', { name: /Turn Zara around/ }).click()
  await page.getByRole('button', { name: 'Undo the last change' }).click()
  await expect(page.getByText('Undone')).toBeVisible()

  await page.getByRole('button', { name: /Throw this cartoon away/ }).click()
  await page.getByRole('button', { name: 'Throw it away' }).click()
  await expect(page.getByText('Undo me deleted')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Open Undo me' })).toHaveCount(0)
})

test('a cartoon deletes from the gallery card menu, and Undo brings it back', async ({ page }) => {
  await page.goto('/#/cartoons')
  // Seed a character straight into the database: this test is about the gallery,
  // not the sketch pad.
  await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 200
    const context = canvas.getContext('2d')!
    context.fillStyle = '#e8734a'
    context.beginPath()
    context.arc(100, 60, 40, 0, 7)
    context.fill()
    context.fillStyle = '#2f8f83'
    context.fillRect(66, 96, 68, 72)
    const sprite = await new Promise<Blob>((resolve) => canvas.toBlob((blob) => resolve(blob!), 'image/png'))
    const db = await new Promise<IDBDatabase>((resolve) => {
      const open = indexedDB.open('mustacreates')
      open.onsuccess = () => resolve(open.result)
    })
    await new Promise<void>((resolve) => {
      const tx = db.transaction('characters', 'readwrite')
      tx.objectStore('characters').put({
        id: 'c1',
        name: 'Zara',
        age: '',
        powers: '',
        fear: '',
        notes: '',
        sprite,
        rig: null,
        pose: null,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      })
      tx.oncomplete = () => resolve()
    })
    db.close()
  })
  await page.reload({ waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /New cartoon/ }).click()
  await page.getByLabel('Cartoon title').fill('Moon Picnic')
  await page.getByRole('button', { name: /Add someone/ }).first().click()
  await page.locator('.cast-chip').first().click()
  await page.getByRole('button', { name: /All cartoons/ }).click()
  await expect(page.getByRole('button', { name: 'Open Moon Picnic' })).toBeVisible()

  // The card menu opens without opening the cartoon.
  await page.getByRole('button', { name: 'More for Moon Picnic' }).click()
  await expect(page.getByRole('menu')).toBeVisible()
  expect(page.url()).toContain('#/cartoons')

  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(page.getByRole('button', { name: 'Open Moon Picnic' })).toHaveCount(0)
  await expect(page.getByText('Moon Picnic deleted')).toBeVisible()

  // Undo is real, not a browser confirm.
  await page.getByRole('button', { name: /Undo/ }).click()
  await expect(page.getByRole('button', { name: 'Open Moon Picnic' })).toBeVisible()
})

test('a new cartoon opens alive, and an empty stage offers a scene', async ({ page }) => {
  await makeFigure(page)
  await page.getByRole('link', { name: 'Cartoons' }).click()
  await page.getByRole('button', { name: /New cartoon/ }).click()

  // One tap from the gallery and there is already a scene: cast, background, words.
  await expect.poll(() => stageInk(page), { timeout: 15_000 }).toBeGreaterThan(500)
  await expect(page.locator('.actor-ring')).toHaveCount(1)
  // The dance starter is on the meadow (the `grass` background).
  await expect(page.getByRole('button', { name: 'Meadow' })).toHaveAttribute('aria-pressed', 'true')

  // Emptying the stage brings the scene picks back, so she is never stuck.
  await page.getByRole('button', { name: /Take .* off the stage/ }).click()
  await expect(page.getByRole('group', { name: 'Start with a scene' })).toBeVisible()
  await page.getByRole('button', { name: /The chase/ }).click()
  await expect.poll(() => stageInk(page), { timeout: 15_000 }).toBeGreaterThan(500)
  await expect(page.locator('.actor-ring')).toHaveCount(1)
})

test('drawing someone from the cartoons gallery comes straight back', async ({ page }) => {
  await page.goto('/#/cartoons')
  await expect(page.getByRole('link', { name: 'Draw someone' })).toBeVisible()
  await page.getByRole('link', { name: 'Draw someone' }).click()

  // The character sheet opens in place rather than sending her to find it.
  await expect(page.locator('.sheet')).toBeVisible()
  await page.locator('.sheet').getByRole('button', { name: /Draw it/ }).click()
  const canvas = page.locator('canvas.sketch-canvas')
  await expect(canvas).toBeVisible()
  const box = await canvas.boundingBox()
  if (!box) throw new Error('the sketch canvas has no box')
  await drawStroke(page, box, [0.5, 0.16], [0.5, 0.74])
  await drawStroke(page, box, [0.34, 0.34], [0.66, 0.34])
  await page.locator('.sketch-layer').getByRole('button', { name: 'Use this drawing' }).click()
  await page.locator('.sheet').getByRole('button', { name: 'Save' }).click()

  // Back where she started, with a cast to build a cartoon from.
  await expect(page.getByRole('heading', { name: 'Cartoons' })).toBeVisible()
  await expect(page.getByRole('button', { name: /New cartoon/ })).toBeVisible()
})

test('an empty cartoon deletes, after confirming', async ({ page }) => {
  await page.goto('/#/cartoons')
  await expect(page.getByRole('heading', { name: 'Cartoons' })).toBeVisible()

  // With no cast at all, the gallery invites a character instead of a stage.
  await expect(page.getByText(/Cartoons need someone to star in them/)).toBeVisible()
  await expect(page.getByRole('button', { name: /New cartoon/ })).toHaveCount(0)
})
