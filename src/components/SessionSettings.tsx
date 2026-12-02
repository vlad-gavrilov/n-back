import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { activeChannels, GRID_SIZES, LETTERS, MAX_N, MIN_N, TRIAL_MS_OPTIONS, type Channel, type Letter, type SessionConfig } from '../game/config'
import type { Messages } from '../i18n'

interface SessionSettingsProps {
  config: SessionConfig
  locked: boolean
  onPractice: (channel: Channel) => void
  onChange: (next: SessionConfig) => void
  onTestSound: (letter?: Letter) => void
  isLetterFeedback: boolean
  onCollapseLetters: () => void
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

type SoundCheckProps = Pick<SessionSettingsProps, 'locked' | 'onTestSound' | 'feedback' | 'isLetterFeedback' | 'onCollapseLetters' | 't'>

function SoundCheck({ locked, onTestSound, feedback, isLetterFeedback, onCollapseLetters, t }: SoundCheckProps) {
  const [expanded, setExpanded] = useState(false)
  const samplesId = useId()

  function toggleLetters() {
    if (expanded) onCollapseLetters()
    setExpanded(!expanded)
  }

  return (
    <div className="sound-check">
      <div>
        <div className="sound-actions">
          <button disabled={locked} onClick={() => onTestSound()}>
            {t.testSound}
          </button>
          <button className="disclosure" disabled={locked} aria-label={t.hearLetters} aria-expanded={expanded} aria-controls={samplesId}
            onClick={toggleLetters}>
            {t.letters}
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
      {(!isLetterFeedback || expanded) && feedback}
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
      <button className="practice-toggle disclosure" disabled={locked} aria-expanded={expanded} aria-controls={choicesId}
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

export function SessionSettings({ config, locked, onChange, onPractice, ...soundProps }: SessionSettingsProps) {
  const { feedback, t } = soundProps
  const modeHintId = useId()
  const optionsRef = useRef<HTMLDivElement>(null)
  const channels = activeChannels(config.mode)
  const intervalIndex = TRIAL_MS_OPTIONS.indexOf(config.trialMs)
  const previousInterval = TRIAL_MS_OPTIONS[intervalIndex - 1]
  const nextInterval = TRIAL_MS_OPTIONS[intervalIndex + 1]
  const seconds = config.trialMs / 1000

  useEffect(() => {
    const options = optionsRef.current
    if (!options) return
    const dialog = options.closest('dialog')
    const scrollTarget = dialog ?? window
    const releaseScrollSpace = () => {
      if ((dialog?.scrollTop ?? window.scrollY) <= 0) options.style.removeProperty('min-block-size')
    }
    scrollTarget.addEventListener('scroll', releaseScrollSpace, { passive: true })
    return () => scrollTarget.removeEventListener('scroll', releaseScrollSpace)
  }, [])

  function toggleChannel(channel: Channel) {
    if (config.mode === channel) return
    const options = optionsRef.current
    const scroller = options?.closest('dialog') ?? document.scrollingElement
    if (options && scroller && scroller.scrollTop > 0) {
      // Shrinking the options past the remaining scroll range would move the button being pressed.
      const remainingScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop)
      const minimumHeight = Math.max(0, options.getBoundingClientRect().height - remainingScroll)
      options.style.minBlockSize = `${minimumHeight}px`
    }
    const other = channel === 'visual' ? 'audio' : 'visual'
    onChange({ ...config, mode: config.mode === 'dual' ? other : 'dual' })
  }

  return (
    <div className="session-settings">
      <fieldset disabled={locked} aria-describedby={modeHintId}>
        <legend>{t.channels}</legend>
        <div className="mode-choices">
          {(['visual', 'audio'] as const).map(channel => (
            <button key={channel} type="button" aria-pressed={channels.includes(channel)} onClick={() => toggleChannel(channel)}>
              {channel === 'visual' ? t.visual : t.audioMode}
            </button>
          ))}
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
      <PracticeChooser n={config.n} locked={locked} onPractice={onPractice} t={t} />
      <div className="channel-options" ref={optionsRef}>
        {channels.includes('visual') && (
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
        {channels.includes('audio') ? (
          <SoundCheck locked={locked} {...soundProps} />
        ) : feedback}
      </div>
    </div>
  )
}
