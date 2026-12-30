import { beforeEach, describe, expect, it, vi } from 'vitest'

// vitest の node 環境には AudioContext がないので、作られた数と鳴らした音を数える偽物を置く（#319）
type Osc = { type: string; frequency: { value: number }; startAt: number; stopAt: number }
let created: FakeAudioContext[]
class FakeAudioContext {
  static startState: AudioContextState = 'running'
  state: AudioContextState = FakeAudioContext.startState
  currentTime = 0
  destination = {}
  resumeCalls = 0
  oscs: Osc[] = []
  gains: { gain: { value: number } }[] = []
  constructor() { created.push(this) }
  resume() { this.resumeCalls++; this.state = 'running'; return Promise.resolve() }
  createOscillator() {
    const o: Osc & { connect: (g: unknown) => unknown; start: (t: number) => void; stop: (t: number) => void } = {
      type: 'sine', frequency: { value: 0 }, startAt: -1, stopAt: -1,
      connect: g => g,
      start: t => { o.startAt = t },
      stop: t => { o.stopAt = t },
    }
    this.oscs.push(o)
    return o
  }
  createGain() {
    const g = { gain: { value: 1 }, connect: (d: unknown) => d }
    this.gains.push(g)
    return g
  }
}

async function load() {
  vi.resetModules() // 使い回しの AudioContext をテストごとに空にする
  return import('./sound')
}

beforeEach(() => {
  created = []
  FakeAudioContext.startState = 'running'
  Object.assign(globalThis, { AudioContext: FakeAudioContext })
})

describe('playBeep', () => {
  it('5回鳴らしても、音の部品（AudioContext）は1つしか作らない', async () => {
    const { playBeep } = await load()
    for (let i = 0; i < 5; i++) playBeep()
    expect(created).toHaveLength(1)
    expect(created[0].oscs).toHaveLength(15)
  })

  it('止まっている（suspended）ときは起こしてから鳴らす', async () => {
    FakeAudioContext.startState = 'suspended'
    const { playBeep } = await load()
    playBeep()
    expect(created[0].resumeCalls).toBe(1)
    playBeep() // もう動いているので、もう一度は起こさない
    expect(created[0].resumeCalls).toBe(1)
  })

  it('鳴らし方は今のまま（矩形波 660・880・1320Hz、0.18秒おき、音量 0.06）', async () => {
    const { playBeep } = await load()
    playBeep()
    const c = created[0]
    expect(c.oscs.map(o => o.type)).toEqual(['square', 'square', 'square'])
    expect(c.oscs.map(o => o.frequency.value)).toEqual([660, 880, 1320])
    expect(c.oscs.map(o => o.startAt)).toEqual([0, 0.18, 0.36])
    expect(c.oscs.map(o => +(o.stopAt - o.startAt).toFixed(2))).toEqual([0.14, 0.14, 0.14])
    expect(c.gains.map(g => g.gain.value)).toEqual([0.06, 0.06, 0.06])
  })

  it('効果音（se.ts）と同じ AudioContext を使う', async () => {
    const sound = await load()
    const se = await import('./se')
    Object.assign(globalThis, { localStorage: { getItem: () => null, setItem: () => {} } })
    sound.playBeep()
    se.playSE('tap')
    expect(created).toHaveLength(1)
  })

  it('AudioContext がない環境では何もしない（落ちない）', async () => {
    Object.assign(globalThis, { AudioContext: undefined })
    const { playBeep } = await load()
    expect(() => playBeep()).not.toThrow()
  })
})
