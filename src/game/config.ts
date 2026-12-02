export type Channel = 'visual' | 'audio'

export interface SessionConfig {
  mode: Channel | 'dual'
  n: number
  gridSize: number
  liveFeedback: boolean
  trialMs: number
}

const CHANNELS_BY_MODE: Record<SessionConfig['mode'], readonly Channel[]> = {
  visual: ['visual'],
  audio: ['audio'],
  dual: ['visual', 'audio'],
}

export function activeChannels(mode: SessionConfig['mode']): readonly Channel[] {
  return CHANNELS_BY_MODE[mode]
}

export const MIN_N = 1
export const MAX_N = 9
export const GRID_SIZES = [2, 3, 4, 5, 6]
export const TRIAL_MS_OPTIONS = [1000, 2000, 3000, 4000, 5000, 6000]
export const DEFAULT_TRIAL_MS = 3000
export const SCORED_TRIALS = 20
export const CUE_MS = 500
export const LETTERS = ['B', 'F', 'H', 'J', 'M', 'Q', 'R', 'W'] as const
export type Letter = (typeof LETTERS)[number]

export const DEFAULT_CONFIG: Readonly<SessionConfig> = {
  mode: 'visual',
  n: 2,
  gridSize: 3,
  liveFeedback: true,
  trialMs: DEFAULT_TRIAL_MS,
}

export function isFixationCell(gridSize: number, index: number): boolean {
  return gridSize === 3 && index === 4
}

export function availablePositions(gridSize: number): number[] {
  return Array.from({ length: gridSize ** 2 }, (_, index) => index)
    .filter(index => !isFixationCell(gridSize, index))
}

export function assertSupportedConfig({ mode, n, gridSize, trialMs }: SessionConfig): void {
  if (
    !Object.hasOwn(CHANNELS_BY_MODE, mode) ||
    !Number.isInteger(n) || n < MIN_N || n > MAX_N ||
    !GRID_SIZES.includes(gridSize) ||
    !TRIAL_MS_OPTIONS.includes(trialMs)
  ) {
    throw new Error('Unsupported session configuration')
  }
}
