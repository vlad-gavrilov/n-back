import type { Ref } from 'react'
import type { Messages } from '../i18n'
import type { AudioState } from '../training/controller'

interface AudioFeedbackProps {
  audio: AudioState
  alertRef: Ref<HTMLDivElement>
  t: Messages
  onRetry: () => void
  onUseVisual?: () => void
}

export function AudioFeedback({ audio, alertRef, t, onRetry, onUseVisual }: AudioFeedbackProps) {
  switch (audio.phase) {
    case 'idle': return null
    case 'loading':
      return <p className="audio-feedback" role="status">{
        audio.purpose === 'sample' ? t.letterPreparing(audio.letter) : audio.purpose === 'test' ? t.soundTestPreparing : t.preparing
      }</p>
    case 'playing':
      return <p className="audio-feedback" role="status">{audio.purpose === 'sample' ? t.letterPlaying(audio.letter) : t.soundTestPlaying}</p>
    case 'success':
      return <p className="audio-feedback" role="status">{audio.purpose === 'sample' ? t.letterPlayed(audio.letter) : t.soundTestPlayed}</p>
    case 'error':
      return (
        <div ref={alertRef} className="audio-feedback error-message" role="alert">
          {audio.purpose === 'sample' ? t.letterError(audio.letter, t.error[audio.code]) : t.error[audio.code]}
          <button onClick={onRetry}>{t.retrySound}</button>
          {onUseVisual && <button onClick={onUseVisual}>{t.useVisual}</button>}
        </div>
      )
  }
}
