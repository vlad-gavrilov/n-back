import { expect, freezeClock, test } from './fixtures'
import { DEFAULT_CONFIG, type SessionConfig } from '../../src/game/config'
import { generateTrials, isTarget, seededRandom } from '../../src/game/sequence'

test('a real near-repeat error opens audio practice and returns to the same Dual result and recommendation', async ({ page }) => {
  await freezeClock(page)
  await page.goto('/')
  await page.getByRole('group', { name: 'Channels', exact: true }).getByRole('button', { name: 'Audio', exact: true }).click()
  await page.getByRole('button', { name: 'Increase N' }).click()
  await page.getByRole('button', { name: 'Decrease interval' }).click()

  const config: SessionConfig = { ...DEFAULT_CONFIG, mode: 'dual', n: 3, trialMs: 2000 }
  const draws: number[] = []
  const random = seededRandom(2)
  const trials = generateTrials(config, () => {
    const draw = random()
    draws.push(draw)
    return draw
  })
  await page.evaluate(draws => {
    const original = Math.random
    let index = 0
    Math.random = () => index < draws.length ? draws[index++] : original()
  }, draws)
  await page.getByRole('button', { name: 'Begin session' }).click()
  await expect(page.getByRole('heading', { name: 'Get ready' })).toBeVisible()
  await page.clock.runFor(3000 + config.n * config.trialMs)
  for (let index = config.n; index < trials.length; index++) {
    if (isTarget(trials, index, config.n, 'visual')) await page.keyboard.press('f')
    // On scored trial 12, B repeats at two and four steps. The three-back letter is R.
    if (isTarget(trials, index, config.n, 'audio') || index === 14) await page.keyboard.press('j')
    await page.clock.runFor(config.trialMs)
  }

  const result = page.locator('.results')
  const recommendation = result.getByRole('button', { name: 'Continue at 4-back' })
  await expect(recommendation).toBeVisible()
  const channelStats = result.locator('.channel-stats')
  await expect(channelStats.getByText('Hits', { exact: true }).locator('+ dd')).toHaveText(['6', '6'])
  await expect(channelStats.getByText('False alarms', { exact: true }).locator('+ dd')).toHaveText(['0', '1'])
  const explanation = result.locator('.repeat-explanation')
  await expect(explanation).toHaveCount(1)
  await expect(explanation).toContainText('Trial 12.')
  await expect(explanation).toContainText('You marked a match on B.')
  await expect(explanation).toContainText('2 and 4 steps back')
  await expect(explanation).toContainText('3 steps back was R')
  const originalResult = await result.innerText()
  await explanation.getByRole('button', { name: 'Practice letter repeats' }).click()

  const mode = page.locator('.training-heading .mode-label')
  await expect(mode).toContainText('Audio')
  await expect(mode).toContainText('Near-repeat practice')
  await expect(page.getByRole('heading', { name: 'Get ready' })).toBeVisible()
  await page.clock.runFor(3000 + trials.length * config.trialMs)
  await expect(result.getByText('False alarms on near repeats')).toBeVisible()
  await result.getByRole('button', { name: 'Back to session' }).click()
  await expect(recommendation).toBeVisible()
  expect(await result.innerText()).toBe(originalResult)

  await result.getByRole('button', { name: 'Practice audio', exact: true }).click()
  await expect(mode).toHaveText('Audio / 3-back')
  await expect(page.getByRole('heading', { name: 'Get ready' })).toBeVisible()
  await page.clock.runFor(3000 + trials.length * config.trialMs)
  await expect(result.locator('.channel-stats h3')).toHaveText('Audio')
  await result.getByRole('button', { name: 'Play Dual', exact: true }).click()
  await expect(mode).toHaveText('Position + sound / 3-back')
  await expect(page.getByRole('heading', { name: 'Get ready' })).toBeVisible()
})
