import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { DEFAULT_CONFIG, type SessionConfig } from '../game/config'
import { scoreRound, type ChannelResponse } from '../game/scoring'
import type { Trial } from '../game/sequence'
import { dictionaries, type Locale } from '../i18n'
import { RoundResult } from './RoundResult'

function renderResult(config: SessionConfig, trials: Trial[], responses: ChannelResponse[], locale: Locale) {
  return renderToStaticMarkup(createElement(RoundResult, {
    config, result: scoreRound(config, trials, responses), busy: false,
    onStart() {}, onPractice() {}, onAdjust() {}, t: dictionaries[locale],
  }))
}

it('describes the pressed position, both observed lags and the actual three-back cell in Russian', () => {
  const config = { ...DEFAULT_CONFIG, n: 3, gridSize: 4 }
  // At the second scored trial, cell 6 was also shown two and four steps back.
  const trials = [6, 8, 6, 2, 6].map(position => ({ position }))
  const result = renderResult(config, trials, [{ channel: 'visual', trial: 4, reactionMs: 100 }], 'ru')
  expect(result).toContain('Показ 2.')
  expect(result).toContain('строка 2, столбец 3')
  expect(result).toContain('2 и 4 шага назад')
  expect(result).toContain('3 шага назад')
  expect(result).toContain('строка 3, столбец 1')
  expect(result).toContain('Тренировать повторы позиций')
})

it('omits the explanation when the player only missed a target, pressed on an unrelated cue or let a near repeat pass', () => {
  const config = { ...DEFAULT_CONFIG, n: 2 }
  // An unanswered target at index 2, an unrelated press at 3 and an unanswered one-back repeat at 4.
  const trials = [0, 1, 0, 2, 2].map(position => ({ position }))
  const result = renderResult(config, trials, [{ channel: 'visual', trial: 3, reactionMs: 100 }], 'en')
  expect(result).not.toContain('Practice position repeats')
  expect(result).not.toContain('You marked a match')
})
