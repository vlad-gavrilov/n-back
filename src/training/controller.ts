import { AudioPlayer, AudioPreparationError, type AudioErrorCode } from '../audio/player'
import { activeChannels, assertSupportedConfig, DEFAULT_CONFIG, type Channel, type Letter, type SessionConfig } from '../game/config'
import { createIdleView, isSessionActive, Session, type InterruptionReason, type SessionView } from '../game/session'

type PreviewRequest = { purpose: 'sample' | 'test'; letter: Letter }
type AudioRequest = PreviewRequest | { purpose: 'session'; n: number }
export type AudioState =
  | { phase: 'idle' }
  | ({ phase: 'playing' | 'success' } & PreviewRequest)
  | ({ phase: 'loading' } & AudioRequest)
  | ({ phase: 'error'; code: AudioErrorCode } & AudioRequest)

export interface TrainingState {
  readonly config: SessionConfig
  readonly view: SessionView
  readonly audio: AudioState
}

type TrainingAudio = Pick<AudioPlayer, 'prepare' | 'play' | 'stop' | 'dispose' | 'onInterrupted'>
const idleAudio = { phase: 'idle' } as const

export function audioLocksControls(audio: AudioState): boolean {
  return audio.phase === 'loading' && audio.purpose !== 'sample'
}

function sameConfig(a: SessionConfig, b: SessionConfig): boolean {
  return a.mode === b.mode && a.n === b.n && a.gridSize === b.gridSize &&
    a.trialMs === b.trialMs && a.liveFeedback === b.liveFeedback
}

function usesAudio(config: SessionConfig): boolean {
  return activeChannels(config.mode).includes('audio')
}

export class TrainingController {
  private state: TrainingState = { config: DEFAULT_CONFIG, view: createIdleView(), audio: idleAudio }
  private readonly listeners = new Set<() => void>()
  private session?: Session
  private preparation?: AbortController

  constructor(private readonly player: TrainingAudio = new AudioPlayer()) {
    player.onInterrupted = () => this.interrupt('audio')
  }

  getSnapshot = (): TrainingState => this.state

  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private update(change: Partial<TrainingState>): void {
    this.state = { ...this.state, ...change }
    for (const listener of this.listeners) listener()
  }

  configure = (config: SessionConfig): void => {
    if (sameConfig(this.state.config, config)) return
    assertSupportedConfig(config)
    this.cancelPreparation()
    this.session?.stop()
    if (usesAudio(this.state.config) && !usesAudio(config)) this.player.dispose()
    else if (!this.session) this.player.stop()
    this.session = undefined
    this.update({ config: { ...config }, view: createIdleView(), audio: idleAudio })
  }

  private get locked(): boolean {
    return audioLocksControls(this.state.audio) || isSessionActive(this.state.view.phase)
  }

  start = async (n = this.state.config.n): Promise<void> => {
    if (this.locked) return
    const config = { ...this.state.config, n }
    assertSupportedConfig(config)
    if (usesAudio(config)) await this.prepare({ purpose: 'session', n })
    else this.beginSession(config)
  }

  switchSoundMode = async (): Promise<void> => {
    const { config } = this.state
    if (this.locked || config.mode === 'visual') return
    this.configure({ ...config, mode: config.mode === 'dual' ? 'audio' : 'dual' })
    await this.start()
  }

  testSound = async (letter?: Letter): Promise<void> => {
    if (this.locked || !usesAudio(this.state.config)) return
    await this.prepare({ purpose: letter ? 'sample' : 'test', letter: letter ?? 'B' })
  }

  retry(): Promise<void> | undefined {
    const { audio } = this.state
    if (audio.phase !== 'error') return
    if (audio.purpose === 'session') return this.start(audio.n)
    return this.testSound(audio.purpose === 'sample' ? audio.letter : undefined)
  }

  private async prepare(request: AudioRequest): Promise<void> {
    this.cancelPreparation()
    if (this.state.audio.phase === 'playing') this.player.stop()
    const pending = new AbortController()
    this.preparation = pending
    this.update({ audio: { ...request, phase: 'loading' } })
    try {
      await this.player.prepare(pending.signal)
      if (pending.signal.aborted) return
      if (request.purpose === 'session') {
        this.beginSession({ ...this.state.config, n: request.n })
      } else {
        const playing = { ...request, phase: 'playing' } as const
        this.update({ audio: playing })
        if (this.state.audio !== playing) return
        this.player.play(request.letter, () => {
          if (this.state.audio === playing) this.update({ audio: { ...request, phase: 'success' } })
        })
      }
    } catch (error) {
      if (!pending.signal.aborted) {
        const code = error instanceof AudioPreparationError ? error.code : 'unknown'
        this.update({ audio: { ...request, phase: 'error', code } })
      }
    } finally {
      if (this.preparation === pending) this.preparation = undefined
    }
  }

  private beginSession(config: SessionConfig): void {
    const session = new Session(
      config,
      view => {
        if (this.session !== session) return
        if (!isSessionActive(view.phase)) this.session = undefined
        this.update({ config, view, audio: idleAudio })
      },
      letter => this.player.play(letter),
      () => this.player.stop(),
    )
    this.session = session
    session.start()
  }

  respond = (channel: Channel, occurredAt?: number): void => { this.session?.respond(channel, occurredAt) }

  interrupt(reason: InterruptionReason): void {
    const { config, audio } = this.state
    if (reason === 'audio' && !usesAudio(config)) return
    this.cancelPreparation()
    if (this.session) {
      this.session.interrupt(reason)
      return
    }
    this.player.stop()
    if (audio.phase === 'playing') {
      this.update({ audio: { ...audio, phase: 'error', code: reason === 'audio' ? 'blocked' : 'interrupted' } })
    } else if (audio.phase === 'loading' && reason === 'audio') {
      this.update({ audio: { ...audio, phase: 'error', code: 'blocked' } })
    } else if (audio.phase === 'loading' || audio.phase === 'success') {
      this.update({ audio: idleAudio })
    }
  }

  private cancelPreparation(): void {
    const pending = this.preparation
    this.preparation = undefined
    pending?.abort()
  }

  dispose(): void {
    this.cancelPreparation()
    this.session?.stop()
    this.session = undefined
    this.player.dispose()
    if (isSessionActive(this.state.view.phase) || this.state.audio.phase !== 'idle') {
      this.update({ view: createIdleView(), audio: idleAudio })
    }
  }
}
