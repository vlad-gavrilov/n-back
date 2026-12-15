import { expect, test } from './fixtures'

for (const source of ['saved', 'system with storage blocked']) {
  test(`paints the dark theme before the app bundle runs (${source})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: source === 'saved' ? 'light' : 'dark' })
    await page.addInitScript(saved => {
      if (saved) localStorage.setItem('nback-theme', 'dark')
      else Object.defineProperty(window, 'localStorage', { get() { throw new Error('Storage blocked') } })
    }, source === 'saved')
    await page.route('**/*.js', route => route.abort())
    await page.goto('/')
    await expect(page.locator('#root')).toBeEmpty()
    await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(21, 24, 32)')
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#151820')
  })
}

test('language selection uses a filled button without underlining the label', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/')
  const english = page.locator('.topbar .language-switch [lang=en]')
  const russian = page.locator('.topbar .language-switch [lang=ru]')
  await expect(english).toHaveCSS('text-decoration-line', 'none')
  const fill = await english.evaluate(button => getComputedStyle(button).backgroundColor)
  await russian.hover()
  await expect(russian).not.toHaveCSS('background-color', fill)
  await russian.click()
  await expect(russian).toHaveCSS('text-decoration-line', 'none')
  await expect(russian).toHaveCSS('background-color', fill)
  await expect(english).not.toHaveCSS('background-color', fill)
})

test('forced colors distinguish selected languages and channels with a border', async ({ page, browserName }) => {
  test.skip(browserName === 'webkit', 'WebKit does not emulate forced colors')
  await page.emulateMedia({ forcedColors: 'active' })
  await page.goto('/')
  for (const selector of ['.topbar .language-switch', 'aside .mode-choices']) {
    const group = page.locator(selector)
    await expect(group.locator('[aria-pressed=true]')).toHaveCSS('border-style', 'solid')
    await expect(group.locator('[aria-pressed=false]')).toHaveCSS('border-style', 'none')
  }
})

test('uses the system theme on each visit until a manual choice is saved', async ({ page }) => {
  const root = page.locator('html')
  await page.emulateMedia({ colorScheme: 'dark' })
  await page.goto('/')
  await expect(root).toHaveAttribute('data-theme', 'dark')
  expect(await page.evaluate(() => localStorage.getItem('nback-theme'))).toBeNull()

  await page.emulateMedia({ colorScheme: 'light' })
  await page.reload()
  await expect(root).toHaveAttribute('data-theme', 'light')
  await page.getByRole('button', { name: 'Switch to dark theme' }).click()
  await expect(root).toHaveAttribute('data-theme', 'dark')
  expect(await page.evaluate(() => localStorage.getItem('nback-theme'))).toBe('dark')
  await page.reload()
  await expect(root).toHaveAttribute('data-theme', 'dark')
})

for (const saved of ['dark', 'light'] as const) {
  test(`honors a previously saved ${saved} theme`, async ({ page }) => {
    await page.addInitScript(value => localStorage.setItem('nback-theme', value), saved)
    await page.emulateMedia({ colorScheme: saved === 'dark' ? 'light' : 'dark' })
    await page.goto('/')
    await expect(page.locator('html')).toHaveAttribute('data-theme', saved)
  })
}
