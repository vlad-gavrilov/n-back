type Cue = number | string

export type RepeatClassification =
  | { kind: 'warmup' | 'target' | 'neutral' }
  | { kind: 'near'; lags: number[] }

export interface RepeatSummary<T extends Cue = Cue> {
  hits: number
  targets: number
  nearErrors: number
  nearOpportunities: number
  firstError: { trial: number; value: T; targetValue: T; lags: number[] } | null
}

export function classifyRepeat(values: readonly Cue[], index: number, n: number): RepeatClassification {
  if (index < n) return { kind: 'warmup' }
  const value = values[index]
  if (value === values[index - n]) return { kind: 'target' }
  const lags = [n - 1, n + 1].filter(lag => lag > 0 && lag <= index && value === values[index - lag])
  return lags.length ? { kind: 'near', lags } : { kind: 'neutral' }
}

export function summarizeRepeats<T extends Cue>(
  values: readonly T[],
  n: number,
  answered: ReadonlySet<number>,
): RepeatSummary<T> {
  const summary: RepeatSummary<T> = { hits: 0, targets: 0, nearErrors: 0, nearOpportunities: 0, firstError: null }
  for (let trial = n; trial < values.length; trial++) {
    const repeat = classifyRepeat(values, trial, n)
    if (repeat.kind === 'target') {
      summary.targets++
      if (answered.has(trial)) summary.hits++
    } else if (repeat.kind === 'near') {
      summary.nearOpportunities++
      if (answered.has(trial)) {
        summary.nearErrors++
        summary.firstError ??= { trial, value: values[trial], targetValue: values[trial - n], lags: repeat.lags }
      }
    }
  }
  return summary
}
