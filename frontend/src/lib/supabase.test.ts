import { afterEach, describe, expect, it, vi } from 'vitest'

// initSupabase は一度できたクライアントを覚えるので、テストごとに読み込みなおす（ApiError も同じ読み込みのものを使う）
async function fresh() {
  vi.resetModules()
  return { ...(await import('./api')), initSupabase: (await import('./supabase')).initSupabase }
}

describe('initSupabase（#213）', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('通信に失敗したら ApiError（送り直してよい）を投げる', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const { initSupabase } = await fresh()
    await expect(initSupabase()).rejects.toMatchObject({ status: 0, code: 'network' })
  })

  it('5xx や中身のない返事も ApiError を投げる', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>starting</html>', { status: 200 })))
    const { initSupabase, ApiError, isRetryable } = await fresh()
    const e = await initSupabase().catch(e => e)
    expect(e).toBeInstanceOf(ApiError)
    expect(isRetryable(e)).toBe(true)
  })

  it('失敗のあと、もう一度呼べばやりなおして成功する', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(new Response('{"error":"internal"}', { status: 503 }))
      .mockResolvedValueOnce(Response.json({ supabaseUrl: 'https://example.supabase.co', supabaseKey: 'k' }))
    vi.stubGlobal('fetch', fetch)
    const { initSupabase, withRetry, LOAD_RETRY } = await fresh()
    const sb = await withRetry(() => initSupabase(), { ...LOAD_RETRY, sleep: async () => {} })
    expect(sb.auth).toBeDefined()
    expect(fetch).toHaveBeenCalledTimes(2)
  })
})

describe('freshAccessToken（#256）', () => {
  const session = (t: string) => ({ access_token: t })
  /** getSession・refreshSession が返すものを決めた、Supabase のログインの偽物 */
  function fakeAuth(current: string | null, refreshed: string | null) {
    const refreshSession = vi.fn(async () => refreshed
      ? { data: { session: session(refreshed) }, error: null }
      : { data: { session: null }, error: { message: 'expired' } })
    const sb = { auth: { getSession: async () => ({ data: { session: current ? session(current) : null } }), refreshSession } }
    return { sb: sb as unknown as Parameters<typeof import('./supabase').freshAccessToken>[0], refreshSession }
  }

  it('裏でもう取り替わっていれば、そのトークンを返す（強く取り替えない）', async () => {
    const { freshAccessToken } = await import('./supabase')
    const { sb, refreshSession } = fakeAuth('new', 'newer')
    await expect(freshAccessToken(sb, 'old')).resolves.toBe('new')
    expect(refreshSession).not.toHaveBeenCalled()
  })

  it('送ったものと同じなら、強く取り替えて新しいトークンを返す', async () => {
    const { freshAccessToken } = await import('./supabase')
    const { sb, refreshSession } = fakeAuth('old', 'new')
    await expect(freshAccessToken(sb, 'old')).resolves.toBe('new')
    expect(refreshSession).toHaveBeenCalledTimes(1)
  })

  it('ログインが切れていれば null', async () => {
    const { freshAccessToken } = await import('./supabase')
    await expect(freshAccessToken(fakeAuth(null, null).sb, 'old')).resolves.toBeNull()
    await expect(freshAccessToken(fakeAuth('old', null).sb, 'old')).resolves.toBeNull()
  })
})
