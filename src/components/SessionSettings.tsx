import { useId, useState, type ReactNode } from 'react'
import { activeChannels, GRID_SIZES, LETTERS, MAX_N, MIN_N, TRIAL_MS_OPTIONS, type Channel, type Letter, type SessionConfig } from '../game/config'
import type { Messages } from '../i18n'

interface SessionSettingsProps {
  config: SessionConfig
  locked: boolean
  onPractice: (channel: Channel) => void
  onChange: (next: SessionConfig) => void
  onTestSound: (letter?: Letter) => void
  feedback: ReactNode
  t: Messages
}

interface StepperProps {
  decreaseLabel: string
  increaseLabel: string
  onDecrease?: () => void
  onIncrease?: () => void
  children: ReactNode
}

function Stepper({ decreaseLabel, increaseLabel, onDecrease, onIncrease, children }: StepperProps) {
  return (
    <div className="stepper">
      <button aria-label={decreaseLabel} disabled={!onDecrease} onClick={onDecrease}>−</button>
      {children}
      <button aria-label={increaseLabel} disabled={!onIncrease} onClick={onIncrease}>+</button>
    </div>
  )
}

function SoundCheck({ locked, onTestSound, feedback, t }: Pick<SessionSettingsProps, 'locked' | 'onTestSound' | 'feedback' | 't'>) {
  const [expanded, setExpanded] = useState(false)
  const samplesId = useId()

  return (
    <div className="sound-check">
      <div>
        <div className="sound-actions">
          <button className="text-button" disabled={locked} onClick={() => onTestSound()}>
            <span aria-hidden="true">♫ </span>{t.testSound}
          </button>
          <button className="text-button" disabled={locked} aria-expanded={expanded} aria-controls={samplesId}
            onClick={() => setExpanded(!expanded)}>
            {t.hearLetters}<span aria-hidden="true">{expanded ? ' ▴' : ' ▾'}</span>
          </button>
        </div>
        <div id={samplesId} className="letter-samples" hidden={!expanded} role="group" aria-label={t.hearLetters}>
          {LETTERS.map(letter => (
            <button key={letter} disabled={locked} aria-label={t.playLetter(letter)} onClick={() => onTestSound(letter)}>
              {letter}
            </button>
          ))}
        </div>
      </div>
      {feedback}
    </div>
  )
}

function PracticeChooser({ locked, onPractice, t, n }: Pick<SessionSettingsProps, 'locked' | 'onPractice' | 't'> & { n: number }) {
  const [expanded, setExpanded] = useState(false)
  const choicesId = useId()

  function launch(channel: Channel) {
    setExpanded(false)
    onPractice(channel)
  }

  return (
    <div className="settings-note">
      <button className="practice-toggle" disabled={locked} aria-expanded={expanded} aria-controls={choicesId}
        onClick={() => setExpanded(!expanded)}>
        {t.practiceNear}
      </button>
      <div id={choicesId} hidden={!expanded}>
        <p>{t.practiceHint(n)}</p>
        <div className="practice-choices">
          <button disabled={locked} aria-label={t.practicePositions} onClick={() => launch('visual')}>{t.positions}</button>
          <button disabled={locked} aria-label={t.practiceLetters} onClick={() => launch('audio')}>{t.sounds}</button>
        </div>
      </div>
    </div>
  )
}

export function SessionSettings({ config, locked, onChange, onTestSound, onPractice, feedback, t }: SessionSettingsProps) {
  const modeHintId = useId()
  const channels = activeChannels(config.mode)
  const intervalIndex = TRIAL_MS_OPTIONS.indexOf(config.trialMs)
  const previousInterval = TRIAL_MS_OPTIONS[intervalIndex - 1]
  const nextInterval = TRIAL_MS_OPTIONS[intervalIndex + 1]
  const seconds = config.trialMs / 1000

  return (
    <>
      <fieldset disabled={locked} aria-describedby={modeHintId}>
        <legend>{t.exercise}</legend>
        <div className="mode-choices">
          {(['visual', 'audio'] as const).map(channel => {
            const other = channel === 'visual' ? 'audio' : 'visual'
            return (
              <label className="check-label" key={channel}>
                <input type="checkbox" checked={channels.includes(channel)} disabled={config.mode === channel}
                  onChange={event => onChange({ ...config, mode: event.currentTarget.checked ? 'dual' : other })} />
                <span>{channel === 'visual' ? t.visual : t.audioMode}</span>
              </label>
            )
          })}
        </div>
        <p className="mode-hint" id={modeHintId}>{t.channelHint}</p>
      </fieldset>

      <fieldset disabled={locked}>
        <legend>{t.lookBack}</legend>
        <Stepper
          decreaseLabel={t.decrease}
          increaseLabel={t.increase}
          onDecrease={config.n === MIN_N ? undefined : () => onChange({ ...config, n: config.n - 1 })}
          onIncrease={config.n === MAX_N ? undefined : () => onChange({ ...config, n: config.n + 1 })}
        >
          <output aria-label={t.level}>{t.number(config.n)}<small>{t.stepUnit(config.n)}</small></output>
        </Stepper>
      </fieldset>

      {config.mode !== 'audio' && (
        <label className="select-label">
          {t.fieldSize}
          <select
            disabled={locked}
            value={config.gridSize}
            onChange={event => onChange({ ...config, gridSize: Number(event.currentTarget.value) })}
          >
            {GRID_SIZES.map(size => <option key={size} value={size}>{size} × {size}</option>)}
          </select>
        </label>
      )}

      <fieldset disabled={locked}>
        <legend>{t.interval}</legend>
        <Stepper
          decreaseLabel={t.decreaseInterval}
          increaseLabel={t.increaseInterval}
          onDecrease={previousInterval === undefined ? undefined : () => onChange({ ...config, trialMs: previousInterval })}
          onIncrease={nextInterval === undefined ? undefined : () => onChange({ ...config, trialMs: nextInterval })}
        >
          <output aria-label={t.interval}>{t.number(seconds)}<small>{t.secondUnit(seconds)}</small></output>
        </Stepper>
      </fieldset>

      <label className="check-label">
        <input
          type="checkbox"
          disabled={locked}
          checked={config.liveFeedback}
          onChange={event => onChange({ ...config, liveFeedback: event.currentTarget.checked })}
        />
        <span>{t.liveFeedback}<small>{t.feedbackHint}</small></span>
      </label>
      {config.mode !== 'visual' ? (
        <SoundCheck locked={locked} onTestSound={onTestSound} feedback={feedback} t={t} />
      ) : feedback}
      <PracticeChooser n={config.n} locked={locked} onPractice={onPractice} t={t} />
    </>
  )
}
