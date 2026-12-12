import { AudioPlayer, AudioPreparationError, type AudioErrorCode } from '../audio/player'
import { activeChannels, assertSupportedConfig, DEFAULT_CONFIG, type Channel, type Letter, type SessionConfig } from '../game/config'
import { generateDrillTrials } from '../game/drillSequence'
import { createIdleView, isSessionActive, Session, type InterruptionReason, type SessionView } from '../game/session'

type PreviewRequest = { purpose: 'sample' | 'test'; letter: Letter }
type AudioRequest = PreviewRequest | { purpose: 'session'; n: number }
export type AudioState =
  | { phase: 'idle' }
  | ({ phase: 'playing' | 'success' } & PreviewRequest)
  | ({ phase: 'loading' } & AudioRequest)
  | ({ phase: 'error'; code: AudioErrorCode } & AudioRequest)

export interface TrainingState {
  readonly practice: Channel | null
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
  private state: TrainingState = { practice: null, config: DEFAULT_CONFIG, view: createIdleView(), audio: idleAudio }
  private readonly listeners = new Set<() => void>()
  private practiceOrigin?: Pick<TrainingState, 'config' | 'view'>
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
    if (this.state.practice || sameConfig(this.state.config, config)) return
    assertSupportedConfig(config)
    this.clearSession(config)
    this.update({ config: { ...config }, view: createIdleView(), audio: idleAudio })
  }

  private get locked(): boolean {
    return audioLocksControls(this.state.audio) || isSessionActive(this.state.view.phase)
  }

  start = async (n = this.state.config.n): Promise<void> => {
    if (this.locked || this.state.practice) return
    const config = { ...this.state.config, n }
    assertSupportedConfig(config)
    await this.startRound(config, null)
  }

  startPractice = async (channel: Channel): Promise<void> => {
    if (this.locked || this.state.practice) return
    const { config, view } = this.state
    this.practiceOrigin = { config, view }
    await this.startRound({ ...config, mode: channel }, channel)
  }

  repeatPractice = async (): Promise<void> => {
    const { config, practice } = this.state
    if (!practice || this.locked) return
    await this.startRound(config, practice)
  }

  returnFromPractice = (): void => {
    if (!this.practiceOrigin) return
    this.clearSession(this.practiceOrigin.config)
    this.restoreOrigin()
  }

  private restoreOrigin(): void {
    const origin = this.practiceOrigin
    this.practiceOrigin = undefined
    this.update({ ...origin, practice: null, audio: idleAudio })
  }

  private async startRound(config: SessionConfig, practice: Channel | null): Promise<void> {
    if (usesAudio(config)) {
      await this.prepare({ purpose: 'session', n: config.n }, practice)
    } else {
      this.cancelPreparation()
      this.beginSession(config, practice)
    }
  }

  switchSoundMode = async (): Promise<void> => {
    const { config } = this.state
    if (this.locked || this.state.practice || config.mode === 'visual') return
    this.configure({ ...config, mode: config.mode === 'dual' ? 'audio' : 'dual' })
    await this.start()
  }

  testSound = async (letter?: Letter): Promise<void> => {
    if (this.locked || this.state.practice || !usesAudio(this.state.config)) return
    await this.prepare({ purpose: letter ? 'sample' : 'test', letter: letter ?? 'B' })
  }

  retry(): Promise<void> | undefined {
    const { audio } = this.state
    if (audio.phase !== 'error') return
    if (audio.purpose === 'session') return this.state.practice ? this.repeatPractice() : this.start(audio.n)
    return this.testSound(audio.purpose === 'sample' ? audio.letter : undefined)
  }

  private async prepare(request: AudioRequest, practice: Channel | null = null): Promise<void> {
    this.cancelPreparation()
    if (this.state.audio.phase === 'playing') this.player.stop()
    const pending = new AbortController()
    this.preparation = pending
    this.update({
      ...(practice && !this.state.practice && {
        practice, config: { ...this.state.config, mode: practice }, view: createIdleView(),
      }),
      audio: { ...request, phase: 'loading' },
    })
    try {
      await this.player.prepare(pending.signal)
      if (pending.signal.aborted) return
      if (request.purpose === 'session') {
        this.beginSession({ ...this.state.config, n: request.n }, practice)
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

  private beginSession(config: SessionConfig, practice: Channel | null): void {
    const session = new Session(
      config,
      view => {
        if (this.session !== session) return
        if (!isSessionActive(view.phase)) this.session = undefined
        const nextView = practice && view.phase === 'complete'
          ? { ...view, result: { ...view.result, nextN: config.n } }
          : view
        this.update({ practice, config, view: nextView, audio: idleAudio })
      },
      letter => this.player.play(letter),
      () => this.player.stop(),
      undefined, undefined, practice ? generateDrillTrials : undefined,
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
    if (audio.phase === 'playing' || (audio.phase === 'loading' && (reason === 'audio' || this.state.practice))) {
      this.update({ audio: { ...audio, phase: 'error', code: reason === 'audio' ? 'blocked' : 'interrupted' } })
    } else if (audio.phase === 'loading' || audio.phase === 'success') {
      this.update({ audio: idleAudio })
    }
  }

  private cancelPreparation(): void {
    const pending = this.preparation
    this.preparation = undefined
    pending?.abort()
  }

  private clearSession(nextConfig?: SessionConfig): void {
    this.cancelPreparation()
    this.session?.stop()
    if (!nextConfig || (usesAudio(this.state.config) && !usesAudio(nextConfig))) this.player.dispose()
    else if (!this.session) this.player.stop()
    this.session = undefined
  }

  dispose(): void {
    this.clearSession()
    if (this.practiceOrigin) this.restoreOrigin()
    else if (isSessionActive(this.state.view.phase) || this.state.audio.phase !== 'idle') {
      this.update({ view: createIdleView(), audio: idleAudio })
    }
  }
}
