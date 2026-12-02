import type { ReactNode } from 'react'
import type { RepeatSummary } from '../game/nearRepeats'
import type { Messages } from '../i18n'

interface PracticeResultProps {
  repeats: RepeatSummary
  busy: boolean
  onRepeat: () => void
  back: ReactNode
  t: Messages
}

export function PracticeResult({ repeats, busy, onRepeat, back, t }: PracticeResultProps) {
  return (
    <div className="results" aria-live="polite">
      <div className="channel-stats">
        <dl>
          <div><dt>{t.exactHits}</dt><dd>{t.number(repeats.hits)} / {t.number(repeats.targets)}</dd></div>
          <div><dt>{t.nearFalseAlarms}</dt><dd>{t.number(repeats.nearErrors)} / {t.number(repeats.nearOpportunities)}</dd></div>
        </dl>
      </div>
      <div className="result-actions">
        <button className="primary-button" disabled={busy} onClick={onRepeat}>{t.repeatDrill}</button>
        {back}
      </div>
    </div>
  )
}
