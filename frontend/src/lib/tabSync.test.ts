import { describe, expect, it } from 'vitest'
import { claimDone, waitForDone, listenForDone } from './tabSync'
import { breakEndFor } from './timerMath'

// navigator.locks のまね: 同じ名前の印は1つだけ。持っている間、ifAvailable の人には null を渡す
function fakeLocks() {
  const held = new Set<string>()
  return {
    held,
    async request(name: string, _o: { ifAvailable: boolean }, cb: (lock: unknown) => unknown) {
      if (held.has(name)) return cb(null)
      held.add(name)
      try { return await cb({ name }) } finally { held.delete(name) }
    },
  }
}

function fakeStorage() {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
}

describe('2つのタブで開いていても、終わったときに送るのは1つだけ（#239）', () => {
  it('同じ終了時刻なら、最初のタブだけが送ってよい。印を持っている間はほかのタブは送らない', async () => {
    const locks = fakeLocks()
    const [a, b] = await Promise.all([claimDone(1000, { locks, holdMs: 50 }), claimDone(1000, { locks, holdMs: 50 })])
    expect([a, b].sort()).toEqual([false, true])
    // 別の回（終了時刻がちがう）は、また送ってよい
    expect(await claimDone(2000, { locks, holdMs: 10 })).toBe(true)
  })

  it('印を持つ時間が過ぎてから気づいたタブは送る（断られたら App が取り直して結果を出す）', async () => {
    const locks = fakeLocks()
    expect(await claimDone(1000, { locks, holdMs: 10 })).toBe(true)
    await new Promise(r => setTimeout(r, 30))
    expect(await claimDone(1000, { locks, holdMs: 10 })).toBe(true)
  })

  it('ロックが使えないブラウザでは、localStorage の印で決める', async () => {
    const storage = fakeStorage()
    expect(await claimDone(1000, { locks: undefined, storage })).toBe(true)
    expect(await claimDone(1000, { locks: undefined, storage })).toBe(false)
    expect(await claimDone(2000, { locks: undefined, storage })).toBe(true)
  })
})

describe('送ったタブの結果を、ほかのタブが受け取る（#239）', () => {
  it('同じ終了時刻の結果だけを受け取る。待つ前に届いていたものも受け取れる', async () => {
    listenForDone()
    const other = new BroadcastChannel('pomo-slime:done')
    other.postMessage({ endAt: 1, slime: { pomodoroCount: 5 } })
    await new Promise(r => setTimeout(r, 20))
    expect(await waitForDone(1, 100)).toEqual({ endAt: 1, slime: { pomodoroCount: 5 } })

    const waiting = waitForDone(2, 1000)
    other.postMessage({ endAt: 3, slime: null })
    other.postMessage({ endAt: 2, slime: null })
    expect(await waiting).toEqual({ endAt: 2, slime: null })
    other.close()
  })

  it('来なければ、待つのをやめる', async () => {
    expect(await waitForDone(99, 20)).toBeUndefined()
  })
})

describe('休憩の終了時刻（#239）', () => {
  it('作業の終了時刻から5分。2つのタブが少しずれて気づいても同じ値になる', () => {
    expect(breakEndFor(10_000, 10_200, 300)).toBe(310_000)
    expect(breakEndFor(10_000, 11_000, 300)).toBe(310_000)
  })
  it('閉じていて1分以上たってから気づいたときは、今から5分', () => {
    expect(breakEndFor(10_000, 200_000, 300)).toBe(500_000)
  })
})
