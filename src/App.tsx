import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { AppHeader, LanguageSwitch } from './components/AppHeader'
import { AudioFeedback } from './components/AudioFeedback'
import { Research, Tutorial } from './components/Help'
import { Modal } from './components/Modal'
import { SessionSettings } from './components/SessionSettings'
import { TrainingPanel } from './components/TrainingPanel'
import type { Channel, Letter } from './game/config'
import { isSessionActive } from './game/session'
import { installFocusModality } from './input/focus'
import { usePreferences } from './preferences/usePreferences'
import { audioLocksControls } from './training/controller'
import { useTraining } from './training/useTraining'

interface Dialog {
  kind: 'help' | 'settings' | 'research'
  opener: HTMLButtonElement
  scrollX: number
  scrollY: number
}

// A 240px sidebar and the page gutters leave about 520px for the field at 864px.
const compactSettingsQuery = '(max-width:864px), (orientation:landscape) and (max-height:560px)'
const compactSettings = () => matchMedia(compactSettingsQuery).matches
function subscribeToLayout(onChange: () => void) {
  const media = matchMedia(compactSettingsQuery)
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

export default function App() {
  const { t, locale, setLocale, theme, toggleTheme } = usePreferences()
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [letterFeedbackVisible, setLetterFeedbackVisible] = useState(false)
  const { controller, state } = useTraining(dialog !== null)
  const { config, view, audio } = state
  const compact = useSyncExternalStore(subscribeToLayout, compactSettings)
  const heading = useRef<HTMLHeadingElement>(null)
  const audioAlert = useRef<HTMLDivElement>(null)
  const practiceOrigin = useRef<Dialog | null>(null)
  const active = isSessionActive(view.phase)
  const locked = active || audioLocksControls(audio)
  useEffect(installFocusModality, [])

  useEffect(() => {
    // Reveal a new failure wherever it landed, without scrolling when an old alert moves.
    if (audio.phase === 'error') audioAlert.current?.scrollIntoView({ block: 'nearest' })
  }, [audio])

  function openDialog(kind: Dialog['kind'], opener: HTMLButtonElement) {
    // Capture the page before moving audio feedback into settings shortens the results.
    setDialog({ kind, opener, scrollX: window.scrollX, scrollY: window.scrollY })
  }

  function startPractice(channel: Channel) {
    practiceOrigin.current = dialog
    setDialog(null)
    void controller.startPractice(channel)
  }

  function returnFromPractice() {
    controller.returnFromPractice()
    if (!practiceOrigin.current) heading.current?.focus({ preventScroll: true })
    setDialog(practiceOrigin.current)
    practiceOrigin.current = null
  }

  function retryAudio() {
    if (audio.phase === 'error' && audio.purpose === 'session') setDialog(null)
    void controller.retry()
  }

  function testSound(letter?: Letter) {
    if (letter) setLetterFeedbackVisible(true)
    void controller.testSound(letter)
  }

  const isLetterFeedback = audio.phase !== 'idle' && audio.purpose === 'sample'
  const feedback = (!isLetterFeedback || letterFeedbackVisible) && <AudioFeedback audio={audio} alertRef={audioAlert} t={t} onRetry={retryAudio}
    onUseVisual={state.practice ? undefined : () => controller.configure({ ...config, mode: 'visual' })} />
  const testFeedback = audio.phase !== 'idle' && audio.purpose !== 'session'
  const feedbackInSidebar = dialog?.kind !== 'settings' && testFeedback && !compact
  const settingsProps = {
    config, locked: locked || Boolean(state.practice), onChange: controller.configure,
    onPractice: startPractice, onTestSound: testSound,
    onCollapseLetters: () => setLetterFeedbackVisible(false), t,
  }
  const languageControl = <LanguageSwitch locale={locale} onChange={setLocale} disabled={locked} label={t.language} />
  const titles = { help: t.helpTitle, settings: t.settings, research: t.researchTitle }

  return (
    <div className="app-shell" data-compact={compact || undefined} data-round-active={active || undefined}>
      <AppHeader t={t} locked={locked} theme={theme} toggleTheme={toggleTheme} languageControl={languageControl}
        onHelp={opener => openDialog('help', opener)} />
      <main className="workspace">
        <aside className="settings">
          <div className="section-heading"><h2>{t.settings}</h2><span aria-hidden="true">↙</span></div>
          <SessionSettings {...settingsProps} feedback={feedbackInSidebar && feedback} />
        </aside>
        <TrainingPanel state={state} controller={controller} headingRef={heading} onReturn={returnFromPractice} t={t}
          openSettings={opener => openDialog('settings', opener)}
          feedback={dialog?.kind !== 'settings' && !feedbackInSidebar && feedback} />
      </main>
      <footer>
        <span>{t.footer}</span>
        <button disabled={locked} onClick={event => openDialog('research', event.currentTarget)}>
          {t.research} <span aria-hidden="true">↗</span>
        </button>
        <a href={`${import.meta.env.BASE_URL}licenses/robotnick2-CC-BY-SA.txt`}>{t.voiceCredit}</a>
        <a href="https://vlad-gavrilov.dev/">{t.byAuthor}</a>
      </footer>
      {dialog && (
        <Modal title={titles[dialog.kind]} close={() => setDialog(null)} t={t} scrollX={dialog.scrollX} scrollY={dialog.scrollY}
          languageControl={languageControl} opener={dialog.opener} fallbackFocusRef={heading}>
          {dialog.kind === 'settings' && <SessionSettings {...settingsProps} feedback={feedback} />}
          {dialog.kind === 'research' && <Research t={t} />}
          {dialog.kind === 'help' && <Tutorial t={t} trialMs={config.trialMs} onClose={() => setDialog(null)} />}
        </Modal>
      )}
    </div>
  )
}
