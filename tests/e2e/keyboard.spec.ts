import { expect, freezeClock, test, type Page } from './fixtures'

async function startDual(page: Page) {
  await page.clock.install()
  await page.goto('/')
  await page.getByRole('group', { name: 'Channels', exact: true }).getByRole('button', { name: 'Audio', exact: true }).click()
  await page.getByRole('button', { name: 'Begin session', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Get ready', exact: true })).toBeVisible()
  await page.clock.runFor(9000)
}

async function expectBothAnswers(page: Page) {
  for (const label of ['Position', 'Audio']) await expect(page.locator('.answers').getByRole('button', { name: new RegExp(`^${label}`) })).toContainText(/Correct|False alarm/)
}

async function dispatchKeys(page: Page, keys: Array<{ key: string; code: string; repeat?: boolean; isComposing?: boolean; ctrlKey?: boolean }>) {
  return page.evaluate(keys => keys.map(key => document.dispatchEvent(new KeyboardEvent('keydown', { ...key, bubbles: true, cancelable: true }))), keys)
}

test('F/J work on the page background, theme button and heading', async ({ page }) => {
  await startDual(page)
  await expect(page.getByRole('button', { name: /^Position/ }).locator('kbd')).toHaveText('F')
  await expect(page.locator('.answers').getByRole('button', { name: /^Audio/ }).locator('kbd')).toHaveText('J')
  for (const target of ['body', '.theme-toggle', '.training-heading h1']) {
    if (target === 'body') await page.evaluate(() => { (document.activeElement as HTMLElement)?.blur() })
    else await page.locator(target).focus()
    await page.keyboard.down('f')
    await page.keyboard.press('j')
    await page.keyboard.up('f')
    await expectBothAnswers(page)
    await page.clock.runFor(3000)
  }
})

test('Russian characters use physical F/J and incomplete codes have a fallback', async ({ page }) => {
  await startDual(page)
  await page.locator('.theme-toggle').focus()
  for (const code of ['physical', '', 'Unidentified']) {
    const dispatched = await dispatchKeys(page, [
      { key: 'а', code: code === 'physical' ? 'KeyF' : code },
      { key: 'о', code: code === 'physical' ? 'KeyJ' : code },
    ])
    expect(dispatched).toEqual([false, false])
    await expectBothAnswers(page)
    await page.clock.runFor(3000)
  }
  await page.keyboard.press('v')
  await page.keyboard.press('a')
  for (const button of await page.locator('.answer-button small').all()) await expect(button).toHaveText('Match')
})

test('global responses ignore editing, composition, modifiers, repeats and consumed events', async ({ page }) => {
  await startDual(page)
  await page.evaluate(() => {
    const input = document.createElement('input'); input.setAttribute('aria-label', 'Keyboard test input'); document.querySelector('main')!.append(input); input.focus()
  })
  await page.keyboard.press('f'); await page.keyboard.press('j')
  await page.evaluate(() => {
    const editor = document.createElement('div'); editor.contentEditable = 'true'; editor.setAttribute('role', 'textbox'); document.querySelector('main')!.append(editor); editor.focus()
  })
  await page.keyboard.press('f'); await page.keyboard.press('j')
  await page.locator('.theme-toggle').focus()
  await dispatchKeys(page, [{ key: 'а', code: 'KeyF', isComposing: true }, { key: 'о', code: 'KeyJ', ctrlKey: true }, { key: 'f', code: 'KeyF', repeat: true }])
  await page.evaluate(() => { const event = new KeyboardEvent('keydown', { key: 'j', code: 'KeyJ', bubbles: true, cancelable: true }); event.preventDefault(); document.dispatchEvent(event) })
  for (const button of await page.locator('.answer-button small').all()) await expect(button).toHaveText('Match')
  await page.keyboard.press('f'); await page.keyboard.press('j')
  await expectBothAnswers(page)
})

test('global Space answers on background but retains button actions', async ({ page }) => {
  await page.clock.install(); await page.goto('/')
  await page.getByRole('button', { name: 'Begin session', exact: true }).click()
  await page.clock.runFor(9000)
  await page.getByRole('heading', { level: 1 }).focus()
  const result = await page.evaluate(() => ({ cancelled: !document.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true })), scroll: scrollY }))
  expect(result.cancelled).toBe(true)
  await expect(page.getByRole('button', { name: /^Position/ })).toContainText(/Correct|False alarm/)
  await page.clock.runFor(3000)
  const theme = await page.locator('html').getAttribute('data-theme')
  await page.locator('.theme-toggle').focus(); await page.keyboard.press('Space')
  await expect(page.locator('html')).not.toHaveAttribute('data-theme', theme!)
  await expect(page.locator('.answer-button small')).toHaveText('Match')
  await page.getByRole('button', { name: 'Stop round' }).focus(); await page.keyboard.press('Enter')
  await expect(page.locator('.interruption-card')).toBeVisible()
})

test('Visual Space answers on a focused link and Enter follows it', async ({ page }) => {
  await freezeClock(page)
  await page.goto('/')
  const begin = page.getByRole('button', { name: 'Begin session', exact: true })
  await begin.click()
  await page.clock.runFor(9000)

  const home = page.locator('a.wordmark')
  await home.press('Space')
  await expect(page.getByRole('button', { name: /^Position/ })).toContainText(/Correct|False alarm/)
  await expect(home).toBeFocused()
  await home.press('Enter')
  await expect(begin).toBeVisible()
})

test('early Space keeps the Visual board in view and a held key does not answer the first trial', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 561 })
  await page.addInitScript(() => localStorage.setItem('nback-locale', 'ru'))
  await freezeClock(page)
  await page.goto('/')
  await page.getByRole('button', { name: 'Начать раунд' }).click()
  await expect(page.locator('.game-region')).toBeFocused()
  const scroll = await page.evaluate(() => scrollY)
  const spacePresses = await page.evaluateHandle(() => {
    const prevented: boolean[] = []
    window.addEventListener('keydown', event => {
      if (event.code === 'Space') prevented.push(event.defaultPrevented)
    })
    return prevented
  })

  await page.keyboard.press('Space')
  await page.clock.runFor(3000)
  await expect(page.getByRole('heading', { name: 'Разминка 1 / 2' })).toBeVisible()
  await page.keyboard.down('Space')
  await page.clock.runFor(6000)
  await page.keyboard.down('Space') // auto-repeat while the key is still held
  await page.keyboard.up('Space')
  expect(await spacePresses.jsonValue()).toEqual([true, true, true])
  const progress = page.getByRole('heading', { name: 'Показ 1 из 20' })
  const stop = page.getByRole('button', { name: /^Стоп/ })
  for (const target of [progress, stop, page.locator('.field')]) await expect(target).toBeInViewport({ ratio: 1 })
  expect(await page.evaluate(() => scrollY)).toBe(scroll)
  const feedback = page.getByRole('button', { name: /^Позиция/ }).locator('small')
  await expect(feedback).toHaveText('Совпадение')
  await page.keyboard.press('Space')
  await expect(feedback).toHaveText(/Верно|Лишнее нажатие/)
  await stop.press('Space')
  await expect(page.locator('.interruption-card')).toBeVisible()
})

test('subscriptions follow the active phase and mode across a restart', async ({ page }) => {
  await page.clock.install(); await page.goto('/')
  const audioKey = [{ key: 'о', code: 'KeyJ' }]
  expect(await dispatchKeys(page, audioKey)).toEqual([true])
  await page.getByRole('button', { name: 'How to play' }).click()
  expect(await dispatchKeys(page, audioKey)).toEqual([true])
  await page.getByRole('button', { name: 'Close dialog' }).click()
  const channelGroup = page.getByRole('group', { name: 'Channels', exact: true })
  await channelGroup.getByRole('button', { name: 'Audio', exact: true }).click()
  await page.getByRole('button', { name: 'Begin session', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Get ready', exact: true })).toBeVisible()
  expect(await dispatchKeys(page, audioKey)).toEqual([true])
  await page.clock.runFor(3000)
  expect(await dispatchKeys(page, audioKey)).toEqual([true])
  await page.clock.runFor(6000)
  expect(await dispatchKeys(page, audioKey)).toEqual([false])
  await page.getByRole('button', { name: 'Stop round' }).click()
  expect(await dispatchKeys(page, audioKey)).toEqual([true])
  await channelGroup.getByRole('button', { name: 'Audio', exact: true }).click()
  await page.getByRole('button', { name: 'Begin session', exact: true }).click()
  await page.clock.runFor(9000)
  expect(await dispatchKeys(page, audioKey)).toEqual([true])
  expect(await dispatchKeys(page, [{ key: ' ', code: 'Space' }])).toEqual([false])
  await page.clock.runFor(60000)
  await expect(page.getByRole('heading', { name: 'Round complete', exact: true })).toBeVisible()
  expect(await dispatchKeys(page, [{ key: ' ', code: 'Space' }])).toEqual([true])
})
