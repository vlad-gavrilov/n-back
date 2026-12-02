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

      const mode = settings.getByRole('group', { name: locale === 'ru' ? 'Каналы' : 'Channels', exact: true })
      await expect(mode).toHaveAccessibleDescription(/\S/)
      const visual = mode.getByRole('button', { name: locale === 'ru' ? 'Визуальный' : 'Visual', exact: true })
      const audio = mode.getByRole('button', { name: locale === 'ru' ? 'Аудио' : 'Audio', exact: true })
      const field = settings.getByRole('combobox', { name: locale === 'ru' ? 'Размер поля' : 'Field size' })
      const soundTest = settings.getByRole('button', { name: locale === 'ru' ? 'Проверить звук' : 'Test sound' })
      const rows = mode.getByRole('button')
      await expect(rows).toHaveCount(2)
      const [top, bottom] = await rows.evaluateAll(buttons => buttons.map(button => button.getBoundingClientRect().toJSON()))
      for (const box of [top, bottom]) {
        // The rows sit inside a 1px border; Firefox reports fractional viewport coordinates.
        expect(Math.abs(box.x - rail.x)).toBeLessThan(1.01)
        expect(Math.abs(box.right - rail.x - rail.width)).toBeLessThan(1.01)
        expect(box.height).toBeGreaterThanOrEqual(44)
      }
      expect(bottom.y).toBeGreaterThanOrEqual(top.bottom)

      await expect(visual).toHaveAttribute('aria-pressed', 'true')
      await expect(audio).toHaveAttribute('aria-pressed', 'false')
      await expect(visual).toBeEnabled()
      const selectedFill = await visual.evaluate(button => getComputedStyle(button).backgroundColor)
      await expect(audio).not.toHaveCSS('background-color', selectedFill)
      await visual.press('Enter')
      await expect(visual).toBeFocused()
      await expect(visual).toHaveAttribute('aria-pressed', 'true')
      await expect(visual).toHaveCSS('background-color', selectedFill)
      await expect(soundTest).toBeHidden()
      await audio.press('Space')
      await expect(audio).toHaveAttribute('aria-pressed', 'true')
      await expect(visual).toHaveAttribute('aria-pressed', 'true')
      await expect(field).toBeVisible()
      await expect(soundTest).toBeVisible()

      await visual.click({ position: { x: top.width - 8, y: top.height / 2 } })
      await expect(visual).toHaveAttribute('aria-pressed', 'false')
      await expect(audio).toBeEnabled()
      await audio.press('Space')
      await expect(audio).toBeFocused()
      await expect(audio).toHaveAttribute('aria-pressed', 'true')
      await expect(field).toBeHidden()
      await visual.click()
      await audio.press('Enter')
      await expect(visual).toHaveAttribute('aria-pressed', 'true')
      await expect(audio).toHaveAttribute('aria-pressed', 'false')
      await expect(field).toBeVisible()
      await expect(soundTest).toBeHidden()
    })
  }
}
