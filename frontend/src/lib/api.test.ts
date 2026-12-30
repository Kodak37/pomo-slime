import { afterEach, describe, expect, it, vi } from 'vitest'
import { ApiError, apiJson, isRetryable, setAuthToken, setTokenRefresher, withRetry, START_RETRY } from './api'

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

describe('apiJson の 401 の取り直し（#256）', () => {
  afterEach(() => { vi.unstubAllGlobals(); setTokenRefresher(null); setAuthToken('') })

  /** 返事を順に返す fetch。送られたトークンを覚える */
  function fakeFetch(statuses: number[]) {
    const tokens: (string | null)[] = []
    const fetch = vi.fn(async (_url: string, init?: RequestInit) => {
      tokens.push(new Headers(init?.headers).get('Authorization'))
      const status = statuses.shift() ?? 200
      return status === 200 ? Response.json({ ok: true }) : Response.json({ error: 'unauthorized' }, { status })
    })
    vi.stubGlobal('fetch', fetch)
    return { fetch, tokens }
  }

  it('スリープ明けで1回目が 401 でも、トークンを取り直して送り直し、通る', async () => {
    const f = fakeFetch([401, 200])
    setAuthToken('old')
    const refresher = vi.fn(async () => 'new')
    setTokenRefresher(refresher)
    await expect(apiJson('/api/pomodoro/done', { method: 'POST' })).resolves.toEqual({ ok: true })
    expect(f.tokens).toEqual(['Bearer old', 'Bearer new'])
    expect(refresher).toHaveBeenCalledWith('old')
    // 次からは新しいトークンで送る
    await apiJson('/api/slime')
    expect(f.tokens[2]).toBe('Bearer new')
  })

  it('取り直しても 401 なら、今までどおり「ログインし直してください」（送るのは2回まで）', async () => {
    const f = fakeFetch([401, 401, 401])
    setAuthToken('old')
    setTokenRefresher(async () => 'new')
    await expect(apiJson('/api/pomodoro/done', { method: 'POST' })).rejects.toMatchObject({ status: 401, code: 'unauthorized', message: 'ログインし直してください' })
    expect(f.fetch).toHaveBeenCalledTimes(2)
  })

  it('ログインが切れていて新しいトークンが取れないときは、送り直さない', async () => {
    for (const result of [null, 'old']) {
      const f = fakeFetch([401])
      setAuthToken('old')
      setTokenRefresher(async () => result)
      await expect(apiJson('/api/pomodoro/done', { method: 'POST' })).rejects.toMatchObject({ code: 'unauthorized' })
      expect(f.fetch).toHaveBeenCalledTimes(1)
    }
  })

  it('取り直しそのものが失敗しても、「ログインし直してください」になる', async () => {
    fakeFetch([401])
    setAuthToken('old')
    setTokenRefresher(async () => { throw new Error('offline') })
    await expect(apiJson('/api/slime')).rejects.toMatchObject({ code: 'unauthorized' })
  })

  it('トークンなし（ログイン前）の 401 は取り直さない', async () => {
    const f = fakeFetch([401])
    const refresher = vi.fn(async () => 'new')
    setTokenRefresher(refresher)
    await expect(apiJson('/api/slime')).rejects.toMatchObject({ code: 'unauthorized' })
    expect(refresher).not.toHaveBeenCalled()
    expect(f.fetch).toHaveBeenCalledTimes(1)
  })

  it('同時にいくつか 401 になっても、取り直しは1回にまとめる', async () => {
    fakeFetch([401, 401, 200, 200])
    setAuthToken('old')
    const refresher = vi.fn(async () => 'new')
    setTokenRefresher(refresher)
    await Promise.all([apiJson('/api/slime'), apiJson('/api/logs')])
    expect(refresher).toHaveBeenCalledTimes(1)
  })
})

describe('apiJson のサーバーの鍵がまだないとき（#324）', () => {
  afterEach(() => { vi.unstubAllGlobals(); setTokenRefresher(null); setAuthToken('') })

  it('503 auth_unavailable は「ログインし直して」ではなく、待ってからためすように出す。トークンは取り直さない', async () => {
    const fetch = vi.fn(async () => Response.json({ error: 'auth_unavailable' }, { status: 503 }))
    vi.stubGlobal('fetch', fetch)
    setAuthToken('tok')
    const refresher = vi.fn(async () => 'new')
    setTokenRefresher(refresher)
    await expect(apiJson('/api/slime')).rejects.toMatchObject({
      status: 503,
      code: 'auth_unavailable',
      message: 'ログインの確かめが今できません。少し待ってからもう一度ためしてください',
    })
    expect(refresher).not.toHaveBeenCalled()
    expect(fetch).toHaveBeenCalledTimes(1)
  })
})
