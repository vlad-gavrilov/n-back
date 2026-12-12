import { afterEach, expect, it, vi } from 'vitest'
import { DEFAULT_CONFIG, LETTERS } from '../game/config'
import { seededRandom } from '../game/sequence'
import { TrainingController } from './controller'

function deferred() {
  let resolve!: () => void
  let reject!: (reason: Error) => void
  const promise = new Promise<void>((done, fail) => { resolve = done; reject = fail })
  return { promise, resolve, reject }
}

function setup(mode: 'dual' | 'audio' = 'dual') {
  vi.useFakeTimers()
  const player = {
    prepare: vi.fn<(signal?: AbortSignal) => Promise<void>>().mockResolvedValue(undefined),
    play: vi.fn<(letter: string, onEnded?: () => void) => void>(),
    stop: vi.fn(),
    dispose: vi.fn(),
    onInterrupted: () => {},
  }
  const trainer = new TrainingController(player)
  trainer.configure({ ...DEFAULT_CONFIG, mode })
  return { trainer, player }
}

afterEach(() => vi.useRealTimers())

it('plays only the latest letter when a new preview replaces a pending one', async () => {
  const { trainer, player } = setup()
  const pending = deferred()
  player.prepare.mockReturnValueOnce(pending.promise)
  const first = trainer.testSound('Q')
  const signal = player.prepare.mock.calls[0][0]
  await trainer.testSound('W')
  pending.resolve()
  await first
  expect(signal?.aborted).toBe(true)
  expect(player.play).toHaveBeenCalledExactlyOnceWith('W', expect.any(Function))
  player.play.mock.lastCall?.[1]?.()
  expect(trainer.getSnapshot().audio).toMatchObject({ phase: 'success', letter: 'W' })
})

it.each(['dual', 'audio'] as const)('retries the selected letter after an interruption without starting a round (%s)', async mode => {
  const { trainer, player } = setup(mode)
  await trainer.testSound('R')
  player.onInterrupted()
  expect(trainer.getSnapshot().audio).toMatchObject({ phase: 'error', letter: 'R', code: 'blocked' })
  await trainer.retry()
  expect(player.play).toHaveBeenLastCalledWith('R', expect.any(Function))
  expect(trainer.getSnapshot().view.phase).toBe('idle')
})

it('stops the current letter before playing another or preparing a round', async () => {
  const { trainer, player } = setup()
  await trainer.testSound('H')
  const finishOld = player.play.mock.lastCall?.[1]
  player.stop.mockClear()
  await trainer.testSound('J')
  expect(player.stop).toHaveBeenCalledOnce()
  finishOld?.()
  expect(trainer.getSnapshot().audio).toMatchObject({ phase: 'playing', letter: 'J' })
  const finishLast = player.play.mock.lastCall?.[1]
  const loadingRound = deferred()
  player.prepare.mockReturnValueOnce(loadingRound.promise)
  const round = trainer.start()
  expect(player.stop).toHaveBeenCalledTimes(2)
  finishLast?.()
  expect(trainer.getSnapshot().audio).toMatchObject({ purpose: 'session', phase: 'loading' })
  loadingRound.resolve()
  await round
  expect(trainer.getSnapshot()).toMatchObject({ audio: { phase: 'idle' }, view: { phase: 'countdown' } })
})

it('starts the round immediately when a selected letter is still loading', async () => {
  const { trainer, player } = setup()
  const pending = deferred()
  player.prepare.mockReturnValueOnce(pending.promise)
  const preview = trainer.testSound('M')
  await trainer.start()
  pending.resolve()
  await preview
  expect(trainer.getSnapshot().view.phase).toBe('countdown')
  expect(player.play).not.toHaveBeenCalled()
})

it('keeps a new Visual round when a cancelled Dual preparation finishes', async () => {
  const { trainer, player } = setup()
  const slow = deferred()
  player.prepare.mockReturnValueOnce(slow.promise)
  const previous = trainer.start(3)
  const signal = player.prepare.mock.calls[0][0]

  trainer.configure(DEFAULT_CONFIG)
  expect(signal?.aborted).toBe(true)
  await trainer.start()
  await vi.advanceTimersByTimeAsync(9000)
  const running = trainer.getSnapshot()
  expect(running.view.phase).toBe('running')
  slow.resolve()
  await previous
  expect(trainer.getSnapshot()).toBe(running)
  expect(player.play).not.toHaveBeenCalled()
})

it('ignores an error from a hidden page after a newer sound test succeeds', async () => {
  const { trainer, player } = setup()
  const slow = deferred()
  player.prepare.mockReturnValueOnce(slow.promise)
  const previous = trainer.testSound()
  trainer.interrupt('hidden')
  await trainer.testSound()
  player.play.mock.lastCall?.[1]?.()
  slow.reject(new Error('Old fetch failed'))
  await previous
  expect(trainer.getSnapshot()).toMatchObject({ audio: { phase: 'success', purpose: 'test' }, view: { phase: 'idle' } })
  expect(player.play).toHaveBeenCalledExactlyOnceWith('B', expect.any(Function))
})

it('lets the user retry a sound test interrupted as the sample starts', async () => {
  const { trainer, player } = setup()
  player.play.mockImplementationOnce(() => player.onInterrupted())
  await trainer.testSound()
  expect(trainer.getSnapshot().audio).toMatchObject({ phase: 'error', purpose: 'test', code: 'blocked' })
  await trainer.retry()
  player.play.mock.lastCall?.[1]?.()
  expect(trainer.getSnapshot()).toMatchObject({ audio: { phase: 'success' }, view: { phase: 'idle' } })
})

it.each(['dual', 'audio'] as const)('retains the failed level while the user leaves the page to restore audio (%s)', async mode => {
  const { trainer, player } = setup(mode)
  const preparing = deferred()
  player.prepare.mockReturnValueOnce(preparing.promise)
  const start = trainer.start(3)
  player.onInterrupted()
  const failed = trainer.getSnapshot()
  expect(failed.audio).toEqual({ phase: 'error', purpose: 'session', n: 3, code: 'blocked' })
  player.onInterrupted()
  trainer.interrupt('hidden')
  trainer.interrupt('orientation')
  preparing.resolve()
  await start
  expect(trainer.getSnapshot()).toBe(failed)
  await trainer.retry()
  expect(trainer.getSnapshot()).toMatchObject({ config: { n: 3 }, view: { phase: 'countdown' } })
})

it('preserves a fresh preparation started from the interruption notification', async () => {
  const { trainer, player } = setup()
  await trainer.start()
  const preparing = deferred()
  player.prepare.mockReturnValueOnce(preparing.promise)
  let restart: Promise<void> | undefined
  const unsubscribe = trainer.subscribe(() => {
    if (trainer.getSnapshot().view.phase === 'interrupted') {
      unsubscribe()
      restart = trainer.start(3)
    }
  })
  trainer.interrupt('stopped')
  expect(trainer.getSnapshot().audio).toEqual({ phase: 'loading', purpose: 'session', n: 3 })
  preparing.resolve()
  await restart
  expect(trainer.getSnapshot()).toMatchObject({ config: { n: 3 }, view: { phase: 'countdown' } })
})

it('ignores duplicate start and sound commands during preparation and play', async () => {
  const { trainer, player } = setup()
  const slow = deferred()
  player.prepare.mockReturnValueOnce(slow.promise)
  const start = trainer.start(3)
  await trainer.testSound()
  await trainer.start(4)
  slow.resolve()
  await start
  await trainer.start(5)
  await trainer.testSound()
  expect(player.prepare).toHaveBeenCalledTimes(1)
  expect(trainer.getSnapshot()).toMatchObject({ config: { n: 3 }, view: { phase: 'countdown' } })
})

it('disposes pending work without publishing a late countdown', async () => {
  const { trainer, player } = setup()
  const slow = deferred()
  player.prepare.mockReturnValueOnce(slow.promise)
  const start = trainer.start()
  trainer.dispose()
  expect(player.prepare.mock.calls[0][0]?.aborted).toBe(true)
  slow.resolve()
  await start
  expect(player.dispose).toHaveBeenCalledOnce()
  expect(trainer.getSnapshot()).toMatchObject({ audio: { phase: 'idle' }, view: { phase: 'idle' } })
  expect(vi.getTimerCount()).toBe(0)
})

it('interrupts an Audio round when sound becomes unavailable during playback', async () => {
  const { trainer, player } = setup('audio')
  await trainer.start()
  await vi.advanceTimersByTimeAsync(3000)
  expect(trainer.getSnapshot().view).toMatchObject({ phase: 'warmup', cue: null })
  player.onInterrupted()
  expect(trainer.getSnapshot().view).toMatchObject({ phase: 'interrupted', reason: 'audio' })
})

it('retains sound resources across Audio and Dual and releases them when returning to Visual', async () => {
  const { trainer, player } = setup('audio')
  await trainer.testSound('W')
  trainer.configure({ ...DEFAULT_CONFIG, mode: 'dual' })
  trainer.configure({ ...DEFAULT_CONFIG, mode: 'audio' })
  expect(player.dispose).not.toHaveBeenCalled()
  trainer.configure(DEFAULT_CONFIG)
  expect(player.dispose).toHaveBeenCalledOnce()
})

it.each(['visual', 'audio'] as const)('plays and repeats a balanced %s drill at the played settings, then restores the normal result', async channel => {
  const { trainer, player } = setup()
  const random = vi.spyOn(Math, 'random').mockImplementation(seededRandom(83))
  try {
    trainer.configure({ ...DEFAULT_CONFIG, mode: 'dual', n: 3, gridSize: 4, trialMs: 1000, liveFeedback: false })
    await trainer.start()
    vi.advanceTimersByTime(26000)
    const origin = trainer.getSnapshot()
    expect(origin.view.result?.nextN).toBe(2)
    player.play.mockClear()

    async function playDrill(start: () => Promise<void>) {
      await start()
      expect(trainer.getSnapshot()).toMatchObject({ practice: channel, view: { phase: 'countdown' }, config: { ...origin.config, mode: channel } })
      vi.advanceTimersByTime(3000)
      const cues = []
      for (let index = 0; index < 23; index++) {
        const { view } = trainer.getSnapshot()
        expect(view.phase).toBe(index < 3 ? 'warmup' : 'running')
        if (channel === 'visual') {
          expect(view.cue).toBeGreaterThanOrEqual(0)
          expect(view.cue).toBeLessThan(16)
          cues.push(view.cue)
        } else {
          expect(view.cue).toBeNull()
          const letter = player.play.mock.lastCall?.[0]
          expect(LETTERS).toContain(letter)
          cues.push(letter)
        }
        trainer.respond(channel)
        vi.advanceTimersByTime(1000)
      }
      const { result } = trainer.getSnapshot().view
      expect(result?.[channel]).toMatchObject({ hits: 6, falseAlarms: 14, repeats: { hits: 6, targets: 6, nearErrors: 6, nearOpportunities: 6 } })
      expect(result?.[channel === 'visual' ? 'audio' : 'visual']).toBeUndefined()
      expect(result?.nextN).toBe(3)
      return cues
    }
    const first = await playDrill(() => trainer.startPractice(channel))
    const second = await playDrill(trainer.repeatPractice)
    expect(second).not.toEqual(first)
    expect(player.play).toHaveBeenCalledTimes(channel === 'audio' ? 46 : 0)

    const drill = trainer.getSnapshot()
    trainer.configure(DEFAULT_CONFIG)
    await trainer.start(4)
    await trainer.switchSoundMode()
    await trainer.testSound('W')
    await trainer.startPractice(channel === 'visual' ? 'audio' : 'visual')
    expect(trainer.getSnapshot()).toBe(drill)
    trainer.returnFromPractice()
    expect(trainer.getSnapshot().view).toBe(origin.view)
    expect(trainer.getSnapshot().config).toBe(origin.config)
    expect(trainer.getSnapshot().practice).toBeNull()
    expect(vi.getTimerCount()).toBe(0)
  } finally {
    random.mockRestore()
  }
})

it.each(['complete', 'interrupted'] as const)('preserves the %s audio drill until its repeat is ready', async phase => {
  const { trainer, player } = setup()
  const origin = trainer.getSnapshot()
  await trainer.startPractice('audio')
  if (phase === 'complete') vi.advanceTimersByTime(69000)
  else trainer.interrupt('stopped')
  const previous = trainer.getSnapshot().view
  expect(previous.phase).toBe(phase)

  const pending = deferred()
  player.prepare.mockReturnValueOnce(pending.promise)
  const repeat = trainer.repeatPractice()
  expect(trainer.getSnapshot()).toMatchObject({ view: previous, audio: { phase: 'loading' } })
  pending.reject(new Error('Audio unavailable'))
  await repeat
  expect(trainer.getSnapshot()).toMatchObject({ view: previous, audio: { phase: 'error' } })

  await trainer.retry()
  expect(trainer.getSnapshot()).toMatchObject({ practice: 'audio', view: { phase: 'countdown' } })
  trainer.returnFromPractice()
  expect(trainer.getSnapshot()).toEqual(origin)
})

it.each(['hidden', 'orientation', 'audio'] as const)('retries the same audio drill after %s cancels preparation', async reason => {
  const { trainer, player } = setup()
  trainer.configure(DEFAULT_CONFIG)
  const origin = trainer.getSnapshot()
  const slow = deferred()
  player.prepare.mockReturnValueOnce(slow.promise)
  const pending = trainer.startPractice('audio')
  const signal = player.prepare.mock.calls[0][0]
  trainer.interrupt(reason)
  expect(signal?.aborted).toBe(true)
  expect(trainer.getSnapshot()).toMatchObject({ practice: 'audio', audio: { purpose: 'session', phase: 'error', n: origin.config.n } })
  await trainer.retry()
  slow.resolve()
  await pending
  expect(trainer.getSnapshot()).toMatchObject({ practice: 'audio', config: { mode: 'audio' }, view: { phase: 'countdown' } })
  vi.advanceTimersByTime(3000)
  player.onInterrupted()
  expect(trainer.getSnapshot().view).toMatchObject({ phase: 'interrupted', reason: 'audio' })
  trainer.returnFromPractice()
  expect(trainer.getSnapshot()).toEqual(origin)
  expect(player.dispose).toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

it('returns to an interrupted normal round after a failed sound load or a pending retry', async () => {
  const { trainer, player } = setup()
  await trainer.start(4)
  trainer.interrupt('stopped')
  const origin = trainer.getSnapshot()
  player.prepare.mockRejectedValueOnce(new Error('Missing letter'))
  await trainer.startPractice('audio')
  expect(trainer.getSnapshot()).toMatchObject({ practice: 'audio', view: { phase: 'idle' }, audio: { phase: 'error', purpose: 'session', n: 4 } })
  const slow = deferred()
  player.prepare.mockReturnValueOnce(slow.promise)
  const retry = trainer.retry()
  trainer.returnFromPractice()
  expect(player.prepare.mock.lastCall?.[0]?.aborted).toBe(true)
  expect(trainer.getSnapshot()).toEqual(origin)
  slow.resolve()
  await retry
  expect(trainer.getSnapshot()).toEqual(origin)
  expect(vi.getTimerCount()).toBe(0)
})

it('disposes an active practice session and discards its scheduled cues', async () => {
  const { trainer, player } = setup()
  const origin = trainer.getSnapshot()
  await trainer.startPractice('audio')
  vi.advanceTimersByTime(3000)
  trainer.dispose()
  vi.advanceTimersByTime(9000)
  expect(player.play).toHaveBeenCalledTimes(1)
  expect(player.dispose).toHaveBeenCalledOnce()
  expect(trainer.getSnapshot()).toEqual(origin)
  expect(vi.getTimerCount()).toBe(0)
})
