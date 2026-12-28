import { describe, expect, it } from 'vitest'
import { ApiError, isRetryable, withRetry, START_RETRY } from './api'

const noSleep = () => Promise.resolve()

/** 失敗を順に返し、なくなったら 'ok' を返す */
function failing(errors: unknown[]) {
  let calls = 0
  const fn = () => { calls++; const e = errors.shift(); return e ? Promise.reject(e) : Promise.resolve('ok') }
  return { fn, calls: () => calls }
}

describe('isRetryable（#205）', () => {
  it('通信の失敗と 5xx は送り直す', () => {
    expect(isRetryable(new ApiError(0, 'network'))).toBe(true)
    expect(isRetryable(new ApiError(500, 'internal'))).toBe(true)
    expect(isRetryable(new ApiError(503, 'internal'))).toBe(true)
  })
  it('サーバーが「数えない」と決めたもの・ログイン切れ・回数の上限は送り直さない', () => {
    expect(isRetryable(new ApiError(400, 'pomodoro_not_started'))).toBe(false)
    expect(isRetryable(new ApiError(409, 'pomodoro_too_early'))).toBe(false)
    expect(isRetryable(new ApiError(401, 'unauthorized'))).toBe(false)
    expect(isRetryable(new ApiError(429, 'too_many'))).toBe(false)
    expect(isRetryable(new Error('x'))).toBe(false)
  })
})

describe('withRetry（#205）', () => {
  it('1回目が通れば、送り直さない', async () => {
    const f = failing([])
    await expect(withRetry(f.fn, { delays: [1, 1], sleep: noSleep })).resolves.toBe('ok')
    expect(f.calls()).toBe(1)
  })
  it('通信の失敗のあとに通れば、その結果を返す', async () => {
    const f = failing([new ApiError(0, 'network'), new ApiError(503, 'internal')])
    const retries: number[] = []
    await expect(withRetry(f.fn, { delays: [1, 1, 1], sleep: noSleep, onRetry: n => retries.push(n) })).resolves.toBe('ok')
    expect(f.calls()).toBe(3)
    expect(retries).toEqual([1, 2])
  })
  it('決めた回数だけ送り直してもだめなら、最後のエラーを投げる', async () => {
    const last = new ApiError(502, 'internal')
    const f = failing([new ApiError(0, 'network'), new ApiError(0, 'network'), last])
    await expect(withRetry(f.fn, { delays: [1, 1], sleep: noSleep })).rejects.toBe(last)
    expect(f.calls()).toBe(3)
  })
  it('400 など送り直さない失敗は、すぐ投げる', async () => {
    const f = failing([new ApiError(400, 'pomodoro_not_started')])
    await expect(withRetry(f.fn, { delays: [1, 1], sleep: noSleep })).rejects.toMatchObject({ code: 'pomodoro_not_started' })
    expect(f.calls()).toBe(1)
  })
  it('送り直すと決めた時間を過ぎるなら、それ以上送らない', async () => {
    let t = 0
    const waits: number[] = []
    const f = failing([new ApiError(0, 'network'), new ApiError(0, 'network'), new ApiError(0, 'network'), new ApiError(0, 'network')])
    await expect(withRetry(f.fn, { ...START_RETRY, now: () => t, sleep: async ms => { waits.push(ms); t += ms } })).rejects.toBeInstanceOf(ApiError)
    // 2秒・5秒のあと、10秒待つと 17秒 ≤ 20秒 なので送る。もう続きはない
    expect(waits).toEqual([2_000, 5_000, 10_000])
    expect(f.calls()).toBe(4)
  })
  it('1回の送信が長くかかって時間を使ったら、残りは送らない', async () => {
    let t = 0
    const waits: number[] = []
    // 1回目が15秒かかって失敗した（起動待ちなど）
    const fn = () => { t += 15_000; return Promise.reject(new ApiError(504, 'internal')) }
    await expect(withRetry(fn, { ...START_RETRY, now: () => t, sleep: async ms => { waits.push(ms); t += ms } })).rejects.toBeInstanceOf(ApiError)
    // 15+2=17 は送る。17+15(2回目)=32 秒たったので、5秒待つのはやめる
    expect(waits).toEqual([2_000])
  })
})
