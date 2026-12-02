import { describe, expect, it } from 'vitest'
import { GRID_SIZES, isFixationCell, LETTERS, MAX_N, MIN_N } from './config'
import { generateDrillValues } from './drillSequence'
import { seededRandom } from './sequence'

function checkSequence<T extends number | string>(values: T[], palette: readonly T[], n: number) {
  expect(values).toHaveLength(n + 20)
  expect(values.every(value => palette.includes(value))).toBe(true)
  const counts = { target: 0, short: 0, long: 0, neutral: 0 }
  for (let i = n; i < values.length; i++) {
    if (values[i] === values[i - n]) {
      counts.target++
      continue
    }
    const short = n > 1 && values[i] === values[i - n + 1]
    const long = i > n && values[i] === values[i - n - 1]
    expect(short && long).toBe(false)
    if (short) counts.short++
    else if (long) counts.long++
    else counts.neutral++
  }
  expect(counts).toEqual({ target: 6, short: n > 1 ? 3 : 0, long: n > 1 ? 3 : 6, neutral: 8 })
}

describe('repeat drill sequences', () => {
  const palettes: (readonly (string | number)[])[] = [
    ...GRID_SIZES.map(size => Array.from({ length: size * size }, (_, i) => i).filter(i => !isFixationCell(size, i))),
    LETTERS,
  ]

  for (let n = MIN_N; n <= MAX_N; n++) {
    it(`meets all quotas on every board and the letter palette at ${n}-back`, () => {
      for (const palette of palettes) {
        for (const random of [seededRandom(32), seededRandom(47), () => 0, () => 0.999999]) {
          checkSequence(generateDrillValues(palette, n, random), palette, n)
        }
      }
    })
    it(`can exhaust the quotas in one pass on four cues with the fallback seed at ${n}-back`, () => {
      const palette = ['W', 'Q', 'H', 'B']
      const seeded = seededRandom(115)
      let draws = 0
      const values = generateDrillValues(palette, n, () => { draws++; return seeded() })
      expect(draws).toBe(n + 2 * 20)
      checkSequence(values, palette, n)
    })
  }

  it('uses a fresh selection of cues after repeated choices leave the remaining lags impossible', () => {
    // At 1-back, consuming every neutral and then every target leaves identical
    // last two cues; a 2-back near repeat would also be an exact target.
    const deadEnd = [0, ...Array.from({ length: 8 }, () => [0.999, 0]).flat(), ...Array<number>(12).fill(0)]
    let draws = 0
    const random = () => {
      if (draws < 8 * deadEnd.length) return deadEnd[draws++ % deadEnd.length]
      draws++
      return 0.999
    }
    const values = generateDrillValues(LETTERS, 1, random)
    expect(draws).toBeLessThanOrEqual(8 * deadEnd.length + LETTERS.length)
    expect(values.every(cue => ['M', 'Q', 'R', 'W'].includes(cue))).toBe(true)
    checkSequence(values, LETTERS, 1)
  })

  it('is reproducible and produces different streams for different seeds', () => {
    const first = generateDrillValues(LETTERS, 3, seededRandom(3))
    expect(generateDrillValues(LETTERS, 3, seededRandom(3))).toEqual(first)
    expect(generateDrillValues(LETTERS, 3, seededRandom(4))).not.toEqual(first)
  })
})
