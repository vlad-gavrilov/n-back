import type { ReactNode, RefObject } from 'react'
import { activeChannels, type Channel, type SessionConfig } from '../game/config'
import type { ChannelResult, SessionResult } from '../game/scoring'
import type { InterruptionReason } from '../game/session'
import type { Messages } from '../i18n'

interface RoundResultProps {
  config: SessionConfig
  result: SessionResult
  busy: boolean
  switchAction?: ReactNode
  onStart: (n?: number) => void
  onPractice: (channel: Channel) => void
  onAdjust: (opener: HTMLButtonElement) => void
  t: Messages
}

interface ChannelStatsProps extends Pick<RoundResultProps, 'config' | 'busy' | 'onPractice' | 't'> {
  channel: Channel
  result: ChannelResult
}

function ChannelStats({ channel, config, result, busy, onPractice, t }: ChannelStatsProps) {
  const error = result.repeats.firstError
  const cue = (value: number | string) => typeof value === 'number'
    ? t.gridCell(Math.floor(value / config.gridSize) + 1, value % config.gridSize + 1)
    : value
  const stats = [
    [t.hits, t.number(result.hits)],
    [t.misses, t.number(result.misses)],
    [t.falseAlarms, t.number(result.falseAlarms)],
    [t.hitRate, t.percent(result.hitRate)],
    [t.falseAlarmRate, t.percent(result.falseAlarmRate)],
    [t.meanReaction, result.meanHitReactionMs === null ? '—' : t.milliseconds(result.meanHitReactionMs)],
  ]

  return (
    <section className="channel-stats">
      <h3>{channel === 'visual' ? t.position : t.audio}</h3>
      <dl>
        {stats.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {error && (
        <div className="repeat-explanation">
          <p>{t.explainRepeat(channel, error.trial - config.n + 1, cue(error.value), error.lags, config.n, cue(error.targetValue))}</p>
          <button className="text-button" disabled={busy} onClick={() => onPractice(channel)}>
            {channel === 'visual' ? t.practicePositionRepeats : t.practiceLetterRepeats}
          </button>
        </div>
      )}
    </section>
  )
}

export function RoundResult({ config, result, busy, switchAction, onStart, onPractice, onAdjust, t }: RoundResultProps) {
  return (
    <div className="results" aria-live="polite">
      <div className="score-banner">
        <span>{t.score}</span>
        <strong>{t.number(result.score)}<small>/ 100</small></strong>
        <p>{t.scoreHint}</p>
      </div>
      <div className="stats-grid">
        {activeChannels(config.mode).map(channel => (
          <ChannelStats key={channel} channel={channel} result={result[channel]!} config={config}
            busy={busy} onPractice={onPractice} t={t} />
        ))}
      </div>
      <div className="result-actions">
        <button className="primary-button" disabled={busy} onClick={() => onStart(result.nextN)}>
          {t.continueAt(result.nextN)} <span aria-hidden="true">↗</span>
        </button>
        {result.nextN !== config.n && (
          <button className="secondary-button" disabled={busy} onClick={() => onStart()}>{t.repeat(config.n)}</button>
        )}
        {switchAction}
        <button id="adjust-session" className="text-button" disabled={busy} onClick={event => onAdjust(event.currentTarget)}>{t.adjust}</button>
      </div>
    </div>
  )
}

interface InterruptionCardProps {
  reason: InterruptionReason
  headingRef: RefObject<HTMLHeadingElement | null>
  busy: boolean
  switchAction?: ReactNode
  preparingSession: boolean
  onStart: () => void
  t: Messages
}

export function InterruptionCard({ reason, headingRef, busy, switchAction, preparingSession, onStart, t }: InterruptionCardProps) {
  return (
    <section className="interruption-card" aria-labelledby="interruption-title">
      <span aria-hidden="true">↺</span>
      <h2 id="interruption-title" ref={headingRef} tabIndex={-1}>{t.roundInterrupted}</h2>
      <p>{t.reason[reason]}</p>
      <p className="interruption-score">{t.notScored}</p>
      <div className="interruption-actions">
        <button className="primary-button" disabled={busy} onClick={() => onStart()}>{preparingSession ? t.preparing : t.startFresh}</button>
        {switchAction}
      </div>
    </section>
  )
}
