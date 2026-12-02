import { describe, expect, it } from 'vitest'
import { classifyRepeat, summarizeRepeats } from './nearRepeats'

describe('classifying a cue in a single channel', () => {
  it('gives an exact target priority over both neighboring lags', () => {
    expect(classifyRepeat([5, 5, 5, 5], 3, 2)).toEqual({ kind: 'target' })
  })

  it('retains both lags when the same value matches both neighbors', () => {
    expect(classifyRepeat(['F', 'B', 'F', 'F'], 3, 2)).toEqual({ kind: 'near', lags: [1, 3] })
  })

  it('checks only positive lags with an available cue', () => {
    const cues = ['F', 'B', 'F']
    expect(classifyRepeat(cues, 0, 1)).toEqual({ kind: 'warmup' })
    expect(classifyRepeat(cues, 1, 1)).toEqual({ kind: 'neutral' })
    expect(classifyRepeat(cues, 2, 1)).toEqual({ kind: 'near', lags: [2] })
    expect(classifyRepeat([0, 0, 1, 1], 1, 3)).toEqual({ kind: 'warmup' })
    expect(classifyRepeat([0, 5, 5], 2, 2)).toEqual({ kind: 'near', lags: [1] })
    expect(classifyRepeat([4, 0, 5, 4], 3, 2)).toEqual({ kind: 'near', lags: [3] })
  })
})

describe('summarizing accepted responses against actual cues', () => {
  const cues = ['B', 'F', 'B', 'J', 'B', 'J', 'J', 'Q', 'J', 'J', 'B', 'B']

  it('counts each near trial once and selects the earliest answered near trial in cue order', () => {
    // Trials 2, 4, 5 and 8 are targets. Trials 6, 9 and 11 repeat at neighboring lags.
    const answered = new Set([11, 6, 0, 2, 4, 7, 28])
    expect(summarizeRepeats(cues, 2, answered)).toEqual({
      hits: 2, targets: 4, nearErrors: 2, nearOpportunities: 3,
      firstError: { trial: 6, value: 'J', targetValue: 'B', lags: [1, 3] },
    })
  })

  it('uses the actual cue and comparison value for a later answered near trial', () => {
    const summary = summarizeRepeats(cues, 2, new Set([11]))
    expect(summary.firstError).toEqual({ trial: 11, value: 'B', targetValue: 'J', lags: [1] })
  })

  it('omits the episode when all near repeats were correctly rejected', () => {
    expect(summarizeRepeats(cues, 2, new Set([1, 2, 7]))).toEqual({
      hits: 1, targets: 4, nearErrors: 0, nearOpportunities: 3, firstError: null,
    })
  })

  it('reports zero opportunities for an all-neutral round', () => {
    expect(summarizeRepeats([0, 1, 2, 3], 1, new Set([1, 2, 3]))).toEqual({
      hits: 0, targets: 0, nearErrors: 0, nearOpportunities: 0, firstError: null,
    })
  })
})
