import { expect, test } from './fixtures'

for (const [width, height] of [[800, 600], [864, 700], [768, 640], [600, 620]]) {
  test(`compact preview keeps the full start button in view at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.addInitScript(() => localStorage.setItem('nback-locale', 'ru'))
    await page.goto('/')
    await page.evaluate(() => document.fonts.ready)
    await expect(page.getByRole('button', { name: 'Начать раунд' })).toBeInViewport({ ratio: 1 })
    const root = page.locator('html')
    expect(await root.evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0)
  })
}

test('short desktop shows field and sound controls together without scrolling', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 641 })
  await page.addInitScript(() => localStorage.setItem('nback-locale', 'ru'))
  await page.goto('/')
  const settings = page.locator('aside.settings')
  await settings.getByRole('button', { name: 'Аудио', exact: true }).click()
  await page.evaluate(() => document.fonts.ready)
  for (const control of [
    settings.getByRole('combobox', { name: 'Размер поля' }),
    settings.getByRole('button', { name: 'Проверить звук' }),
    settings.getByRole('button', { name: 'Послушать буквы' }),
    page.getByRole('button', { name: 'Начать раунд' }),
    page.getByRole('contentinfo'),
  ]) await expect(control).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(641)
})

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
      const channels = mode.getByRole('button')
      await expect(channels).toHaveCount(2)
      const left = (await visual.boundingBox())!
      const right = (await audio.boundingBox())!
      expect(left.y).toBe(right.y)
      expect(left.x + left.width).toBeLessThanOrEqual(right.x)
      expect(Math.abs(left.width - right.width)).toBeLessThanOrEqual(1)
      expect(Math.min(left.height, right.height)).toBeGreaterThanOrEqual(44)
      expect(await channels.evaluateAll(buttons => buttons.every(button => button.scrollWidth <= button.clientWidth))).toBe(true)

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
      await expect(audio).toHaveCSS('background-color', selectedFill)
      await expect(visual).toHaveCSS('background-color', selectedFill)
      await expect(field).toBeVisible()
      await expect(soundTest).toBeVisible()
      const soundButton = await soundTest.evaluate(button => {
        const label = document.createRange()
        label.selectNodeContents(button)
        return { width: button.getBoundingClientRect().width, lines: label.getClientRects().length }
      })
      expect(Math.abs(soundButton.width - first.width), 'practice and sound share a column edge').toBeLessThanOrEqual(1)
      expect(soundButton.lines, 'sound action label fits on one line').toBe(1)

      await visual.click({ position: { x: left.width - 8, y: left.height / 2 } })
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

for (const [width, height] of [[1024, 850], [390, 932], [375, 560]]) {
  test(`shared settings stay in place when channels change at ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height })
    await page.goto('/')
    const compact = width < 865
    if (compact) await page.getByRole('button', { name: 'Session settings' }).click()
    const settings = compact ? page.getByRole('dialog') : page.locator('aside.settings')
    await page.evaluate(() => document.fonts.ready)

    const channels = settings.getByRole('group', { name: 'Channels' })
    const visual = channels.getByRole('button', { name: 'Visual' })
    const audio = channels.getByRole('button', { name: 'Audio' })
    const grid = settings.getByRole('combobox', { name: 'Field size' })
    const sound = settings.getByRole('button', { name: 'Test sound' })
    if (height === 560) {
      // Start partway down the sheet with both switches visible, as after a short swipe.
      await settings.evaluate(panel => {
        const buttons = panel.querySelector('.mode-choices')!.getBoundingClientRect()
        panel.scrollTop += Math.max(24, buttons.bottom - panel.getBoundingClientRect().bottom + 24)
      })
      expect(await settings.evaluate(panel => panel.scrollTop)).toBeGreaterThan(0)
    }

    const measure = () => settings.evaluate(panel => {
      const shared = [...panel.querySelectorAll('h2, .mode-choices button, .stepper, .check-label input, .practice-toggle')]
      const conditional = [...panel.querySelectorAll('select, .sound-actions button')]
      return {
        positions: shared.map(control => {
          const { x, y } = control.getBoundingClientRect()
          return { control: control.getAttribute('aria-label') ?? control.textContent?.trim(), x, y }
        }),
        scroll: panel.scrollTop,
        overflow: panel.scrollWidth > panel.clientWidth || document.documentElement.scrollWidth > innerWidth,
        sharedFirst: shared.every(control => conditional.every(dependent =>
          Boolean(control.compareDocumentPosition(dependent) & Node.DOCUMENT_POSITION_FOLLOWING))),
      }
    })
    const initial = await measure()
    for (const [button, hasGrid, hasSound] of [
      [audio, true, true], [visual, false, true], [visual, true, true], [audio, true, false],
    ] as const) {
      // A real click at the visible row avoids the test runner scrolling the panel between samples.
      const box = (await button.boundingBox())!
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
      await expect(grid).toBeVisible({ visible: hasGrid })
      await expect(sound).toBeVisible({ visible: hasSound })
      const current = await measure()
      expect(current.positions).toEqual(initial.positions)
      expect(current.scroll).toBe(initial.scroll)
      expect(current.overflow).toBe(false)
      expect(current.sharedFirst, 'shared controls precede channel-specific controls in DOM order').toBe(true)
    }
  })
}

test('switching from Dual to Audio at the bottom of the desktop page preserves the scroll position', async ({ page }) => {
  await page.setViewportSize({ width: 865, height: 700 })
  await page.addInitScript(() => localStorage.setItem('nback-locale', 'ru'))
  await page.goto('/')
  const channels = page.getByRole('group', { name: 'Каналы', exact: true })
  const audio = channels.getByRole('button', { name: 'Аудио' })
  const visual = channels.getByRole('button', { name: 'Визуальный' })
  await audio.click()
  // The collapsed short desktop panel fits the viewport. Expand practice to scroll.
  await page.getByRole('button', { name: 'Близкие повторы', exact: true }).click()
  await page.evaluate(async () => {
    await document.fonts.ready
    window.scrollTo(0, document.documentElement.scrollHeight)
  })
  const measure = () => audio.evaluate(button => ({
    scroll: window.scrollY,
    audioTop: button.getBoundingClientRect().top,
    footerTop: document.querySelector('footer')!.getBoundingClientRect().top,
  }))
  const before = await measure()
  expect(before.scroll).toBeGreaterThan(0)
  const box = (await visual.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(visual).toHaveAttribute('aria-pressed', 'false')
  await expect(audio).toHaveAttribute('aria-pressed', 'true')
  expect(await measure()).toEqual(before)
})

for (const expandedLetters of [false, true]) {
  const change = expandedLetters ? 'disable Audio with letters expanded' : 'disable Visual at the bottom'
  test(`switching channels in a scrolled mobile dialog preserves position: ${change}`, async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 })
    await page.addInitScript(() => localStorage.setItem('nback-locale', 'ru'))
    await page.goto('/')
    await page.getByRole('button', { name: 'Настройки раунда' }).click()
    const dialog = page.getByRole('dialog')
    const channels = dialog.getByRole('group', { name: 'Каналы' })
    const audio = channels.getByRole('button', { name: 'Аудио' })
    const visual = channels.getByRole('button', { name: 'Визуальный' })
    await audio.click()
    if (expandedLetters) {
      await dialog.getByRole('button', { name: 'Послушать буквы' }).click()
      await expect(dialog.getByRole('group', { name: 'Послушать буквы' })).toBeVisible()
    }
    const target = expandedLetters ? audio : visual
    const point = await target.evaluate(async (button, expanded) => {
      await document.fonts.ready
      const panel = button.closest('dialog')!
      panel.scrollTop = panel.scrollHeight
      const edge = panel.getBoundingClientRect().top + panel.clientTop
      // With samples expanded, scroll up just enough to reach the Audio switch.
      if (expanded) panel.scrollTop += Math.min(0, button.getBoundingClientRect().bottom - edge - 16)
      const box = button.getBoundingClientRect()
      return { x: box.left + box.width / 2, y: (Math.max(edge, box.top) + box.bottom) / 2 }
    }, expandedLetters)
    const measure = () => target.evaluate(button => {
      const panel = button.closest('dialog')!
      return { scroll: panel.scrollTop, buttonTop: button.getBoundingClientRect().top, dialogTop: panel.getBoundingClientRect().top }
    })
    const before = await measure()
    expect(before.scroll).toBeGreaterThan(0)
    await page.mouse.click(point.x, point.y)
    await expect(target).toHaveAttribute('aria-pressed', 'false')
    await expect(expandedLetters ? visual : audio).toHaveAttribute('aria-pressed', 'true')
    expect(await measure()).toEqual(before)
  })
}
