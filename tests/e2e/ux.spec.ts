import { expect, freezeClock, test, type Page } from './fixtures'
import { tabToNextControl } from './keyboard-navigation'
import { dictionaries, localeNames, locales } from '../../src/i18n'

async function dualSettings(page: Page) {
  await page.setViewportSize({ width: 430, height: 932 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Session settings' }).click()
  await page.getByRole('dialog').getByRole('group', { name: 'Channels', exact: true }).getByRole('button', { name: 'Audio', exact: true }).click()
  return page.getByRole('dialog')
}

for (const width of [1024, 320]) test(`Russian sound check stays on one line without shifting settings at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 850 })
  await page.addInitScript(() => localStorage.setItem('nback-locale', 'ru'))
  await freezeClock(page)
  await page.goto('/')
  const t = dictionaries.ru
  const settings = width === 320 ? page.getByRole('dialog') : page.locator('aside.settings')
  if (width === 320) await page.getByRole('button', { name: t.sessionSettings }).click()
  await settings.getByRole('group', { name: 'Каналы', exact: true }).getByRole('button', { name: 'Аудио', exact: true }).click()
  const button = settings.getByRole('button', { name: t.testSound, exact: true })
  await button.scrollIntoViewIfNeeded()
  await page.evaluate(() => document.fonts.ready)
  const note = settings.locator('.settings-note')
  const initialTop = (await note.boundingBox())!.y

  async function expectStatus(message: string) {
    const status = settings.getByText(message, { exact: true })
    await expect(status).toBeVisible()
    expect((await note.boundingBox())!.y).toBeCloseTo(initialTop, 0)
    const lines = await status.evaluate(element => {
      const range = document.createRange()
      range.selectNodeContents(element)
      return range.getClientRects().length
    })
    expect(lines).toBe(1)
  }

  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/audio/*.wav*', async route => { await pending; await route.continue() })
  try {
    await button.click()
    await expectStatus(t.soundTestPreparing)
  } finally {
    release()
  }
  await expectStatus(t.soundTestPlaying)
  await page.clock.runFor(100)
  await expectStatus(t.soundTestPlayed)
})

for (const layout of ['mobile', 'desktop']) {
  const mobile = layout === 'mobile'
  for (const action of ['sound test', 'letter sample']) {
    test(`${layout} settings reveal the ${action} error and recovery buttons with letters open`, async ({ page }) => {
      await page.setViewportSize(mobile ? { width: 375, height: 667 } : { width: 1366, height: 768 })
      await page.addInitScript(() => localStorage.setItem('nback-locale', 'ru'))
      await page.route('**/audio/*.wav*', route => route.fulfill({ status: 503 }))
      await page.goto('/')
      const t = dictionaries.ru
      if (mobile) await page.getByRole('button', { name: t.sessionSettings }).click()
      const settings = mobile ? page.getByRole('dialog') : page.locator('aside.settings')
      await settings.getByRole('button', { name: t.audioMode, exact: true }).click()
      if (mobile) await settings.evaluate(element => { element.scrollTop = element.scrollHeight })
      await settings.getByRole('button', { name: t.hearLetters }).click()
      await settings.getByRole('button', { name: action === 'sound test' ? t.testSound : t.playLetter('Q') }).click()

      const alert = settings.getByRole('alert')
      await expect(alert).toContainText(t.error.load)
      await expect(alert).toBeInViewport({ ratio: 1 })
      await expect(alert.getByRole('button', { name: t.retrySound })).toBeInViewport({ ratio: 1 })
      await expect(alert.getByRole('button', { name: t.useVisual })).toBeInViewport({ ratio: 1 })
    })
  }
}

test('sound test error and retry stay inside mobile settings', async ({ page }) => {
  await freezeClock(page)
  await page.route('**/audio/*.wav*', route => route.fulfill({ status: 503, body: 'Unavailable' }))
  const dialog = await dualSettings(page)
  await dialog.getByRole('button', { name: 'Test sound', exact: true }).click()
  await expect(dialog.getByRole('alert')).toContainText('Sounds could not be loaded')
  await expect(page.getByRole('alert')).toHaveCount(1)
  await page.unrouteAll()
  await dialog.getByRole('alert').getByRole('button', { name: 'Try again', exact: true }).click()
  await expect.poll(() => page.evaluate(() =>
    (window as unknown as { __testAudioContext: { startedSamples: number } }).__testAudioContext.startedSamples,
  )).toBe(1)
  await expect(dialog.getByText('Test sound played.', { exact: true })).toHaveCount(0)
  await page.clock.runFor(100)
  await expect(dialog.getByRole('status').filter({ hasText: 'Test sound played.' })).toBeVisible()
  await expect(dialog).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('.countdown')).toHaveCount(0)
  await expect(page.locator('.start-row')).toHaveCount(1)
})

test('pending sound test moves to main screen when settings close', async ({ page }) => {
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/audio/*.wav*', async route => { await pending; await route.continue() })
  try {
    const dialog = await dualSettings(page)
    await dialog.getByRole('button', { name: 'Test sound', exact: true }).click()
    await expect(dialog.getByRole('status').filter({ hasText: /Preparing test sound|Test sound played/ })).toContainText('Preparing test sound')
    await expect(dialog.getByRole('button', { name: localeNames.ru, exact: true })).toBeDisabled()
    await dialog.getByRole('button', { name: 'Close dialog' }).click()
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
    await expect(page.getByRole('status').filter({ hasText: /Preparing test sound|Test sound played/ })).toContainText('Preparing test sound')
    release()
    await expect(page.getByRole('status').filter({ hasText: /Preparing test sound|Test sound played/ })).toContainText('Test sound played')
    await expect(page.getByRole('button', { name: 'Begin session', exact: true })).toBeEnabled()
    await expect(page.getByRole('heading', { name: 'Get ready', exact: true })).toHaveCount(0)
  } finally { release() }
})

test('sound test timeout is visible, translates and offers visual mode', async ({ page }) => {
  await page.clock.install()
  let release!: () => void
  const pending = new Promise<void>(resolve => { release = resolve })
  await page.route('**/audio/*.wav*', async route => { await pending; await route.abort() })
  try {
    const dialog = await dualSettings(page)
    await dialog.getByRole('button', { name: 'Test sound', exact: true }).click()
    await expect(dialog.getByRole('status').filter({ hasText: /Preparing test sound|Test sound played/ })).toContainText('Preparing test sound')
    await page.clock.runFor(8001)
    await expect(dialog.getByRole('alert')).toContainText('Sound loading timed out')
    await dialog.getByRole('button', { name: localeNames.ru, exact: true }).click()
    await expect(dialog.getByRole('alert')).toContainText('Истекло время подготовки звука')
    await dialog.getByRole('button', { name: 'Выбрать визуальный режим' }).click()
    const channelGroup = dialog.getByRole('group', { name: 'Каналы', exact: true })
    await expect(channelGroup.getByRole('button', { name: 'Визуальный', exact: true })).toHaveAttribute('aria-pressed', 'true')
    await expect(channelGroup.getByRole('button', { name: 'Аудио', exact: true })).toHaveAttribute('aria-pressed', 'false')
    await expect(dialog.getByRole('alert')).toHaveCount(0)
  } finally { release() }
})

test('F/J select their own channel after Tab onto either response button', async ({ page, browserName }) => {
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('group', { name: 'Channels', exact: true }).getByRole('button', { name: 'Audio', exact: true }).click()
  await page.getByRole('button', { name: 'Begin session', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Get ready', exact: true })).toBeVisible()
  await page.clock.runFor(9000)
  const position = page.getByRole('button', { name: /^Position/ })
  const audio = page.locator('.answers').getByRole('button', { name: /^Audio/ })
  await tabToNextControl(page, browserName)
  await expect(position).toBeFocused()
  await page.keyboard.press('j')
  await expect(audio).toContainText(/Correct|False alarm/)
  await expect(position.locator('small')).toHaveText('Match')
  await page.keyboard.press('f')
  await expect(position).toContainText(/Correct|False alarm/)
  await page.clock.runFor(3000)
  await tabToNextControl(page, browserName)
  await expect(audio).toBeFocused()
  await page.keyboard.press('f')
  await expect(position).toContainText(/Correct|False alarm/)
  await expect(audio.locator('small')).toHaveText('Match')
  await page.keyboard.press('j')
  await expect(audio).toContainText(/Correct|False alarm/)
})

test('native response keys act once and held Enter does not answer later trials', async ({ page, browserName }) => {
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('button', { name: 'Begin session', exact: true }).click()
  await page.clock.runFor(9000)
  const position = page.getByRole('button', { name: /^Position/ })
  await tabToNextControl(page, browserName)
  await expect(position).toBeFocused()
  await page.keyboard.down('Enter')
  await expect(position).toContainText(/Correct|False alarm/)
  await page.clock.runFor(3000)
  await page.keyboard.down('Enter')
  await expect(position.locator('small')).toHaveText('Match')
  await page.keyboard.up('Enter')
  await page.keyboard.press('Space')
  await expect(position).toContainText(/Correct|False alarm/)
  await page.clock.runFor(3000)
  await page.keyboard.press('Control+Space')
  await expect(position.locator('small')).toHaveText('Match')
  await page.keyboard.press('Enter')
  await expect(position).toContainText(/Correct|False alarm/)
})

for (const mobile of [false, true]) test(`adjust settings preserves results until a real change (mobile=${mobile})`, async ({ page }) => {
  await page.clock.install()
  await page.setViewportSize({ width: mobile ? 430 : 1440, height: mobile ? 932 : 900 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Begin session', exact: true }).click()
  await page.clock.runFor(69000)
  const score = page.locator('.score-banner strong')
  const result = await score.textContent()
  await page.getByRole('button', { name: 'Adjust session', exact: true }).click()
  const settings = page.getByRole('dialog')
  await expect(settings).toBeVisible()
  await settings.getByRole('combobox', { name: 'Field size', exact: true }).selectOption('3')
  await settings.getByRole('button', { name: 'Close dialog' }).click()
  await expect(score).toHaveText(result!)
  await page.getByRole('button', { name: /Switch to .* theme/ }).click()
  await expect(score).toHaveText(result!)
  await page.getByRole('button', { name: 'Adjust session', exact: true }).click()
  await settings.getByRole('button', { name: localeNames.ru, exact: true }).click()
  await settings.getByRole('button', { name: 'Закрыть окно' }).click()
  await expect(score).toHaveText(result!)
  await page.getByRole('button', { name: 'Изменить настройки', exact: true }).click()
  await settings.getByRole('button', { name: 'Увеличить N' }).click()
  await settings.getByRole('button', { name: 'Закрыть окно' }).click()
  await expect(page.locator('.results')).toHaveCount(0)
})

for (const locale of locales) test(`interrupted practice actions have equal widths in ${locale}`, async ({ page }) => {
  const t = dictionaries[locale]
  await page.addInitScript(lang => localStorage.setItem('nback-locale', lang), locale)
  await page.goto('/')
  await page.getByRole('button', { name: t.practiceNear, exact: true }).click()
  await page.getByRole('button', { name: t.practicePositions }).click()
  await page.getByRole('button', { name: t.stop }).click()
  const card = page.locator('.interruption-card')
  await expect(card).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  for (const width of [1280, 320]) {
    await page.setViewportSize({ width, height: 850 })
    const restart = (await card.getByRole('button', { name: t.startFresh }).boundingBox())!
    const back = (await card.getByRole('button', { name: t.backToSession }).boundingBox())!
    expect(restart.x).toBe(back.x)
    expect(restart.width).toBe(back.width)
    expect(restart.y + restart.height).toBeLessThanOrEqual(back.y)
  }
})

for (const [width, height] of [[320,850],[430,700],[430,932],[568,320],[932,430],[744,1133],[1133,744],[1440,900]]) test(`interruption card layout and focus at ${width}×${height} in both languages/themes`, async ({ page }) => {
  await page.setViewportSize({ width, height })
  await page.goto('/')
  for (const locale of locales) {
    const t = dictionaries[locale]
    if (locale !== 'en') {
      const mobile = await page.locator('.mobile-settings').isVisible()
      if (mobile) await page.locator('.mobile-settings').click()
      await page.getByRole('button', { name: localeNames[locale], exact: true }).click()
      if (mobile) await page.getByRole('dialog').locator('.icon-button').click()
    }
    for (let theme = 0; theme < 2; theme++) {
      const begin = page.getByRole('button', { name: t.begin, exact: true }).or(page.getByRole('button', { name: t.startFresh, exact: true }))
      await begin.click()
      await page.evaluate(() => screen.orientation.dispatchEvent(new Event('change')))
      const card = page.locator('.interruption-card')
      await expect(card).toBeVisible()
      await expect(card.getByRole('heading')).toBeFocused()
      await expect(page.locator('.field, .answer-button')).toHaveCount(0)
      await expect(card.getByRole('button')).toHaveCount(1)
      const layout = await page.evaluate(() => {
        const card = document.querySelector('.interruption-card')!.getBoundingClientRect()
        return { headingBottom: document.querySelector('.training-heading')!.getBoundingClientRect().bottom, cardTop: card.top, cardBottom: card.bottom, footerTop: document.querySelector('footer')!.getBoundingClientRect().top, overflow: document.documentElement.scrollWidth > innerWidth }
      })
      expect(layout.overflow).toBe(false)
      expect(layout.cardTop).toBeGreaterThanOrEqual(layout.headingBottom)
      expect(layout.footerTop).toBeGreaterThanOrEqual(layout.cardBottom)
      await page.locator('.theme-toggle').click()
    }
  }
  await page.getByRole('button', { name: dictionaries.ru.startFresh, exact: true }).click()
  await expect(page.locator('.game-region')).toBeFocused()
})
