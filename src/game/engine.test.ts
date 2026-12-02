import { describe, expect, it } from 'vitest'
import { LETTERS, generateTrials, isTarget, scoreRound, recommendLevel, seededRandom, type ChannelResponse, type SessionConfig } from './engine'

const config: SessionConfig = { mode: 'dual', n: 2, gridSize: 3, liveFeedback: true, trialMs: 3000 }
describe('sequence contract', () => {
  for (const mode of ['visual', 'audio', 'dual'] as const) for (let n = 1; n <= 9; n++) for (let gridSize = 2; gridSize <= 6; gridSize++) {
    it(`${mode}, ${n}-back, ${gridSize}×${gridSize}: exact targets and no accidental matches`, () => {
      const trials = generateTrials({ ...config, mode, n, gridSize }, seededRandom(n * 10 + gridSize))
      expect(trials).toHaveLength(n + 20)
      let visual = 0, audio = 0, both = 0
      for (let i = n; i < trials.length; i++) {
        const v = trials[i].position !== undefined && trials[i].position === trials[i - n].position
        const a = trials[i].letter !== undefined && trials[i].letter === trials[i - n].letter
        visual += Number(v); audio += Number(a); both += Number(v && a)
      }
      expect(visual).toBe(mode === 'audio' ? 0 : 6)
      expect(audio).toBe(mode === 'visual' ? 0 : 6)
      expect(both).toBe(mode === 'dual' ? 2 : 0)
      for (const t of trials) {
        if (mode === 'audio') {
          expect(t.position).toBeUndefined()
        } else {
          expect(t.position).toBeGreaterThanOrEqual(0)
          expect(t.position).toBeLessThan(gridSize * gridSize)
          if (gridSize === 3) expect(t.position).not.toBe(4)
        }
        if (mode === 'visual') expect(t.letter).toBeUndefined()
        else expect(LETTERS).toContain(t.letter)
      }
    })
  }
  it('replays a known sequence of positions and letters for the same seed', () => {
    const trials = generateTrials(config, seededRandom(42))
    expect(trials.map(trial => `${trial.position}${trial.letter}`).join(' ')).toBe(
      '3R 0M 0F 0M 1H 0R 5H 0R 0H 2Q 5R 3J 5B 0M 6H 0Q 1H 0H 7W 5F 1W 2B',
    )
  })
  it('replays the original visual-only sequence for the same seed', () => {
    const trials = generateTrials({ ...config, mode: 'visual' }, seededRandom(42))
    expect(trials.map(trial => trial.position).join(' ')).toBe('3 7 0 7 6 7 0 7 2 0 1 7 1 3 0 3 2 3 7 5 6 2')
  })

  it('never treats missing positions as a visual target', () => {
    expect(isTarget([{ letter: 'F' }, { letter: 'F' }], 1, 1, 'visual')).toBe(false)
  })

  it('finds no audio targets in a visual-only round', () => {
    const trials = generateTrials({ ...config, mode: 'visual' }, seededRandom(127))
    expect(trials.some((_, index) => isTarget(trials, index, config.n, 'audio'))).toBe(false)
  })
  it('rejects unsupported configuration', () => { expect(() => generateTrials({ ...config, n: 0 })).toThrow(); expect(() => generateTrials({ ...config, trialMs: 1234 })).toThrow(); expect(() => generateTrials({ ...config, trialMs: 1000 })).not.toThrow() })
})
describe('results', () => {
  it('classifies each channel using only its accepted responses and observed cues', () => {
    const trials = [
      { position: 0, letter: 'B' }, { position: 1, letter: 'F' },
      { position: 1, letter: 'B' }, { position: 0, letter: 'B' },
    ] as const
    const result = scoreRound(config, trials, [
      { trial: 1, channel: 'visual', reactionMs: 0 },
      { trial: 2, channel: 'visual', reactionMs: config.trialMs },
      { trial: 3, channel: 'visual', reactionMs: 0 },
      { trial: 3, channel: 'visual', reactionMs: 800 },
      { trial: 2, channel: 'audio', reactionMs: 500 },
      { trial: 3, channel: 'audio', reactionMs: NaN },
    ])
    expect(result.visual?.repeats).toEqual({ hits: 0, targets: 0, nearErrors: 1, nearOpportunities: 2,
      firstError: { trial: 3, value: 0, targetValue: 1, lags: [3] } })
    expect(result.audio?.repeats).toEqual({ hits: 1, targets: 1, nearErrors: 0, nearOpportunities: 1, firstError: null })
  })
  it('scores and recommends the next level using only the active audio channel', () => {
    const audioConfig = { ...config, mode: 'audio' } as const
    const trials = generateTrials(audioConfig, seededRandom(42))
    const responses: ChannelResponse[] = []
    for (let trial = audioConfig.n; trial < trials.length; trial++) {
      responses.push({ trial, channel: 'visual', reactionMs: 50 })
      if (trials[trial].letter === trials[trial - audioConfig.n].letter) {
        responses.push({ trial, channel: 'audio', reactionMs: 250 })
      }
    }
    const perfect = scoreRound(audioConfig, trials, responses)
    expect(perfect.visual).toBeUndefined()
    expect(perfect).toMatchObject({
      audio: { hits: 6, misses: 0, falseAlarms: 0, correctRejections: 14, meanHitReactionMs: 250 },
      score: 100, nextN: 3,
    })
    expect(scoreRound(audioConfig, trials, [])).toMatchObject({ score: 0, nextN: 1, audio: { misses: 6 } })
  })

  it('averages asymmetric Dual scores before applying the round floor', () => {
    const oneBack = { ...config, n: 1 }
    const trials = [
      { position: 0, letter: 'B' }, { position: 0, letter: 'F' },
      { position: 1, letter: 'F' }, { position: 2, letter: 'J' },
    ] as const
    const audioOnly = scoreRound(oneBack, trials, [{ trial: 2, channel: 'audio', reactionMs: 100 }])
    expect(audioOnly).toMatchObject({ visual: { score: 0 }, audio: { score: 100 }, score: 50 })

    const mixed = scoreRound(oneBack, trials, [
      { trial: 1, channel: 'visual', reactionMs: 100 },
      { trial: 3, channel: 'audio', reactionMs: 100 },
    ])
    expect(mixed).toMatchObject({ visual: { score: 100 }, audio: { score: -50 }, score: 25 })
  })

  it('scores silence as zero, with no hit reaction time', () => {
    const result = scoreRound(config, generateTrials(config, seededRandom(2)), [])
    expect(result.score).toBe(0)
    expect(result.visual).toMatchObject({ hits: 0, misses: 6, falseAlarms: 0, correctRejections: 14, meanHitReactionMs: null })
  })
  it('scores perfect answers and ignores warmup, duplicates and invalid times', () => {
    const trials = generateTrials(config, seededRandom(9))
    const responses: ChannelResponse[] = [{ trial: 0, channel: 'visual' as const, reactionMs: 20 }]
    for (let i = config.n; i < trials.length; i++) for (const channel of ['visual', 'audio'] as const) {
      if (channel === 'visual' ? trials[i].position === trials[i - config.n].position : trials[i].letter === trials[i - config.n].letter) {
        for (const reactionMs of [Number.NaN, -1, config.trialMs, 250, 900]) {
          responses.push({ trial: i, channel, reactionMs })
        }
      }
    }
    responses.push({ trial: config.n, channel: 'audio', reactionMs: 3000 })
    const result = scoreRound(config, trials, responses)
    expect(result.score).toBe(100)
    expect(result.visual?.meanHitReactionMs).toBe(250)
    expect(result.audio?.meanHitReactionMs).toBe(250)
  })
  it('penalizes every non-target response, including the final trial', () => {
    const trials = generateTrials(config, seededRandom(9))
    const responses = trials.flatMap((_, trial) => ['visual', 'audio'].map(channel => ({ trial, channel: channel as 'visual' | 'audio', reactionMs: 0 })))
    expect(scoreRound(config, trials, responses).visual).toMatchObject({ hits: 6, falseAlarms: 14, meanHitReactionMs: 0 })
    expect(scoreRound(config, trials, responses).score).toBe(0)
  })
  it('floors a below-chance round at zero while keeping raw channel stats', () => {
    const trials = generateTrials(config, seededRandom(9))
    const responses: ChannelResponse[] = []
    for (let i = config.n; i < trials.length; i++) if (trials[i].position !== trials[i - config.n].position) responses.push({ trial: i, channel: 'visual' as const, reactionMs: 100 })
    const result = scoreRound(config, trials, responses)
    expect(result.visual).toMatchObject({ hits: 0, misses: 6, falseAlarms: 14, correctRejections: 0, falseAlarmRate: 1 })
    expect(result.score).toBe(0)
  })
  it('bounds valid reaction times by the configured interval', () => {
    const paced = { ...config, trialMs: 2000 }
    const trials = generateTrials(paced, seededRandom(9))
    const target = trials.findIndex((t, i, all) => i >= config.n && t.position === all[i - config.n].position)
    const responses: ChannelResponse[] = [{ trial: target, channel: 'visual' as const, reactionMs: 1999 }]
    expect(scoreRound(paced, trials, responses).visual?.hits).toBe(1)
    expect(scoreRound(paced, trials, [{ trial: target, channel: 'visual' as const, reactionMs: 2000 }]).visual?.hits).toBe(0)
  })
})
describe('level recommendation', () => {
  it('requires both channels to pass and lets either channel lower N', () => {
    expect(recommendLevel(2, [2, 2])).toBe(3)
    expect(recommendLevel(2, [2, 3])).toBe(2)
    expect(recommendLevel(2, [0, 6])).toBe(1)
    expect(recommendLevel(1, [6])).toBe(1)
    expect(recommendLevel(9, [0])).toBe(9)
  })
})
