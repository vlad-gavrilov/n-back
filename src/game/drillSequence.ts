import { availablePositions, LETTERS, MAX_N, MIN_N, SCORED_TRIALS, type SessionConfig } from './config'
import { seededRandom, type Trial } from './sequence'

const kinds = ['target', 'short', 'long', 'neutral'] as const
type Kind = typeof kinds[number]
type Random = () => number

function pick<T>(choices: readonly T[], random: Random): T {
  return choices[Math.floor(random() * choices.length)]
}

function buildSequence<T>(palette: readonly T[], n: number, random: Random): T[] | null {
  const remaining: Record<Kind, number> = { target: 6, short: n > 1 ? 3 : 0, long: n > 1 ? 3 : 6, neutral: 8 }
  const values = Array.from({ length: n }, () => pick(palette, random))
  while (values.length < n + SCORED_TRIALS) {
    const index = values.length
    const target = values[index - n]
    const short = n > 1 ? values[index - n + 1] : undefined
    const long = values[index - n - 1]
    const options: Record<Kind, T[]> = {
      target: [target],
      short: short !== undefined && short !== target && short !== long ? [short] : [],
      long: long !== undefined && long !== target && long !== short ? [long] : [],
      neutral: palette.filter(value => value !== target && value !== short && value !== long),
    }
    const bag: Kind[] = []
    for (const kind of kinds) {
      if (options[kind].length) bag.push(...Array<Kind>(remaining[kind]).fill(kind))
    }
    // A feasible choice now can leave only impossible lags for the last few trials.
    if (!bag.length) return null
    const chosen = pick(bag, random)
    values.push(pick(options[chosen], random))
    remaining[chosen]--
  }
  return values
}

export function generateDrillValues<T extends number | string>(
  palette: readonly T[],
  n: number,
  random: Random = Math.random,
): T[] {
  const choices = [...new Set(palette)]
  if (choices.length < 4 || !Number.isInteger(n) || n < MIN_N || n > MAX_N) {
    throw new Error('Unsupported drill palette or N')
  }
  for (let attempt = 0; attempt < 8; attempt++) {
    const values = buildSequence(choices, n, random)
    if (values) return values
  }
  // This draw stream completes for each supported N with any four distinct cues.
  const fallbackPalette: T[] = []
  while (fallbackPalette.length < 4) {
    const index = Math.floor(random() * choices.length)
    fallbackPalette.push(choices.splice(index, 1)[0])
  }
  const fallback = buildSequence(fallbackPalette, n, seededRandom(115))
  if (!fallback) throw new Error('Invalid drill fallback')
  return fallback
}

export function generateDrillTrials(config: SessionConfig, random = Math.random): Trial[] {
  if (config.mode === 'audio') {
    return generateDrillValues(LETTERS, config.n, random).map(letter => ({ letter }))
  }
  if (config.mode !== 'visual') throw new Error('Practice requires a single channel')
  return generateDrillValues(availablePositions(config.gridSize), config.n, random).map(position => ({ position }))
}
