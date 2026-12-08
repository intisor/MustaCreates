import { expect, test } from '@playwright/test'

test.use({ viewport: { width: 420, height: 860 } })

/**
 * Replaces the phone's speech engine with one that only records what it was asked
 * to say, so the reader's "Read to me" button can be tested without audio.
 */
async function fakeSpeech(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    const spoken: string[] = []
    class FakeUtterance {
      text: string
      rate = 1
      pitch = 1
      onend: (() => void) | null = null
      onerror: (() => void) | null = null
      constructor(text: string) {
        this.text = text
      }
    }
    const synth = {
      speak(utterance: FakeUtterance) {
        spoken.push(utterance.text)
        // Finish at a speaking pace, so a real reader has time to press Stop.
        window.setTimeout(() => utterance.onend?.(), 500)
      },
      cancel() {},
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', {
      value: FakeUtterance,
      configurable: true,
    })
    Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true })
    Object.defineProperty(window, '__spoken', { value: spoken })
  })
}

declare global {
  interface Window {
    __spoken?: string[]
  }
}

test('a page can be read out loud with the phone voice', async ({ page }) => {
  await fakeSpeech(page)
  await page.goto('/#/stories')
  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill('Read to me')
  await page.locator('.page-card').first().locator('textarea').fill(
    'Zara climbed the hill. She froze the river. The moon said thank you.',
  )
  await page.getByRole('button', { name: /All stories/ }).click()
  await page.getByRole('button', { name: 'Read Read to me' }).click()

  await page.locator('.reader-page').click()

  const say = page.getByRole('button', { name: /Read to me/ })
  await expect(say).toBeVisible()
  await say.click()

  // Spoken in sentence-sized chunks, in order, and nothing lost.
  await expect
    .poll(async () => page.evaluate(() => window.__spoken?.join(' ') ?? ''))
    .toContain('The moon said thank you.')
  const spoken = await page.evaluate(() => window.__spoken ?? [])
  expect(spoken.join(' ')).toBe(
    'Zara climbed the hill. She froze the river. The moon said thank you.',
  )
})

test('turning the page stops the voice so it cannot read the wrong page', async ({ page }) => {
  await fakeSpeech(page)
  await page.goto('/#/stories')
  await page.getByRole('button', { name: /New story/ }).click()
  await page.getByLabel('Story title').fill('Two voices')
  await page.locator('.page-card').first().locator('textarea').fill('First page words.')
  await page.getByRole('button', { name: 'Add a page' }).click()
  await page.locator('.page-card').nth(1).locator('textarea').fill('Second page words.')
  await page.getByRole('button', { name: /All stories/ }).click()
  await page.getByRole('button', { name: 'Read Two voices' }).click()

  await page.locator('.reader-page').click()
  await page.getByRole('button', { name: /Read to me/ }).click()
  await expect(page.getByRole('button', { name: /Stop reading/ })).toBeVisible()

  await page.keyboard.press('ArrowRight')
  await expect(page.locator('.reader-words')).toHaveText('Second page words.')
  // The new page shows its own Read button, not a stuck "Stop reading".
  await expect(page.getByRole('button', { name: /Stop reading/ })).toHaveCount(0)
})

test('a page with no words has nothing to read out', async ({ page }) => {
  await fakeSpeech(page)
  await page.goto('/#/stories')
  await page.getByRole('button', { name: /New story/ }).click()
  // A page that only has a picture: no narration button to confuse her.
  await page.getByRole('button', { name: 'Delete page' }).click()
  await page.getByRole('button', { name: /All stories/ }).click()
  await page.getByRole('button', { name: /^Read / }).first().click()
  await expect(page.getByRole('button', { name: /Read to me/ })).toHaveCount(0)
})
