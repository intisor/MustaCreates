import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 420, height: 860 } })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true })
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true })
  })
})

test('going offline says so, and the story still saves', async ({ page, context }) => {
  await page.goto('/#/stories')
  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill('No signal story')
  await page.locator('.page-card').first().locator('textarea').fill('Written with no bars.')

  await context.setOffline(true)
  await expect(page.locator('.banner-offline')).toContainText('Offline')

  // Keep writing while offline, then come back and reload: the words must survive.
  // (A reload while offline is blocked by the test harness, not by the app.)
  await page.locator('.page-card').first().locator('textarea').fill('Written with no bars at all.')
  await page.waitForTimeout(900)

  await context.setOffline(false)
  await expect(page.locator('.banner-offline')).toHaveCount(0)

  await page.reload()
  await expect(page.locator('.page-card').first().locator('textarea')).toHaveValue(
    'Written with no bars at all.',
  )
})

test('a failed save tells her instead of pretending it worked', async ({ page }) => {
  await page.goto('/#/stories')
  await page.getByRole('button', { name: /New story/ }).click()

  // Break storage the way a full disk would.
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function put() {
      throw new DOMException('The disk is full', 'QuotaExceededError')
    }
    Object.defineProperty(window, '__restorePut', { value: () => (IDBObjectStore.prototype.put = original) })
  })

  await page.locator('.page-card').first().locator('textarea').fill('This cannot be saved.')
  await page.waitForTimeout(900)

  const alert = page.locator('.banner-error')
  await expect(alert).toContainText('too big to save')
  await alert.getByRole('button', { name: 'Dismiss' }).click()
  await expect(page.locator('.banner-error')).toHaveCount(0)
})
