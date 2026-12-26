import { describe, expect, it } from 'vitest'
import { reloadOnFail, type ReloadEnv } from './reloadOnFail'

function env(start: number) {
  let stored: string | null = null
  let reloads = 0
  let now = start
  const e: ReloadEnv = { now: () => now, get: () => stored, set: v => { stored = v }, reload: () => { reloads++ } }
  return { e, reloads: () => reloads, advance: (ms: number) => { now += ms } }
}

describe('reloadOnFail（#150）', () => {
  it('読み込めたら、そのまま返す', async () => {
    const t = env(1_000_000)
    await expect(reloadOnFail(() => Promise.resolve('ok'), t.e)()).resolves.toBe('ok')
    expect(t.reloads()).toBe(0)
  })
  it('読み込みに失敗したら、ページを読み込みなおす', async () => {
    const t = env(1_000_000)
    void reloadOnFail(() => Promise.reject(new Error('chunk')), t.e)()
    await new Promise(r => setTimeout(r, 0))
    expect(t.reloads()).toBe(1)
  })
  it('1分以内にまた失敗したら、読み込みなおさずエラーにする（繰り返さない）', async () => {
    const t = env(1_000_000)
    void reloadOnFail(() => Promise.reject(new Error('chunk')), t.e)()
    await new Promise(r => setTimeout(r, 0))
    t.advance(10_000)
    await expect(reloadOnFail(() => Promise.reject(new Error('chunk')), t.e)()).rejects.toThrow('chunk')
    expect(t.reloads()).toBe(1)
  })
})
