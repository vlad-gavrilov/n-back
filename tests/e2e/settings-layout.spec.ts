import { expect, test } from './fixtures'

for (const width of [865, 320]) {
  for (const locale of ['ru', 'en']) {
    test(`settings controls align and fit in ${locale} at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 })
      await page.addInitScript(lang => localStorage.setItem('nback-locale', lang), locale)
      await page.goto('/')
      const compact = width === 320
      if (compact) await page.locator('.mobile-settings').click()
      const settings = compact ? page.getByRole('dialog') : page.locator('aside.settings')
      await page.evaluate(() => document.fonts.ready)
      const rail = (await settings.locator('.stepper').first().boundingBox())!

      const practice = settings.locator('.settings-note')
      const toggle = practice.locator('button[aria-expanded]')
      await toggle.focus()
      await toggle.press('Enter')
      await expect(toggle).toHaveAttribute('aria-expanded', 'true')
      const header = (await toggle.boundingBox())!
      expect.soft(Math.abs(header.x - rail.x), 'left edge of practice header').toBeLessThanOrEqual(1)
      expect.soft(Math.abs(header.width - rail.width), 'full-width practice header').toBeLessThanOrEqual(1)

      const choices = practice.locator('.practice-choices button')
      await expect(choices).toHaveCount(2)
      const [first, second] = await choices.evaluateAll(buttons => buttons.map(button => {
        const box = button.getBoundingClientRect()
        const range = document.createRange()
        range.selectNodeContents(button)
        const lines = Array.from(range.getClientRects())
        return {
          x: box.x, y: box.y, right: box.right, width: box.width,
          fits: lines.length === 1 && lines[0].left >= box.left - 1 && lines[0].right <= box.right + 1,
        }
      }))
      expect.soft(Math.abs(first.x - rail.x), 'left action reaches rail edge').toBeLessThanOrEqual(1)
      expect.soft(Math.abs(second.right - rail.x - rail.width), 'right action reaches rail edge').toBeLessThanOrEqual(1)
      expect.soft(Math.abs(first.y - second.y), 'actions share a row').toBeLessThanOrEqual(1)
      expect.soft(Math.abs(first.width - second.width), 'equal action widths').toBeLessThanOrEqual(1)
      expect.soft(first.fits && second.fits, 'single-line action labels fit their buttons').toBe(true)
      await toggle.press('Space')
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      await expect(choices.first()).toBeHidden()

      const mode = settings.getByRole('combobox', { name: locale === 'ru' ? 'Режим' : 'Exercise' })
      await expect(mode).toBeVisible()
      await expect(mode.getByRole('option')).toHaveCount(3)
      const select = (await mode.boundingBox())!
      expect(Math.abs(select.x - rail.x)).toBeLessThanOrEqual(1)
      expect(Math.abs(select.width - rail.width)).toBeLessThanOrEqual(1)
      for (const value of ['audio', 'dual', 'visual']) {
        await mode.selectOption(value)
        await expect(mode).toHaveValue(value)
      }
    })
  }
}
