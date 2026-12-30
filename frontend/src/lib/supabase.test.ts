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

describe('ログインの部品だけを作る（#353）', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('保存先の名前は、前の createClient と同じ sb-<プロジェクト>-auth-token', async () => {
    const { authStorageKey } = await import('./supabase')
    expect(authStorageKey('https://abcdefghijklmnop.supabase.co')).toBe('sb-abcdefghijklmnop-auth-token')
    expect(authStorageKey('https://abcdefghijklmnop.supabase.co/')).toBe('sb-abcdefghijklmnop-auth-token')
  })

  it('作ったログインの部品は、その名前・auth/v1・apikey を使う', async () => {
    const { createAuthClient } = await import('./supabase')
    const { AuthClient } = await import('@supabase/auth-js')
    const { auth } = createAuthClient(AuthClient, 'https://abcdefghijklmnop.supabase.co', 'anon-key')
    const a = auth as unknown as { storageKey: string; url: string; headers: Record<string, string>; persistSession: boolean; autoRefreshToken: boolean; detectSessionInUrl: boolean; flowType: string }
    expect(a.storageKey).toBe('sb-abcdefghijklmnop-auth-token')
    expect(a.url).toBe('https://abcdefghijklmnop.supabase.co/auth/v1')
    expect(a.headers).toMatchObject({ apikey: 'anon-key', Authorization: 'Bearer anon-key' })
    expect([a.persistSession, a.autoRefreshToken, a.detectSessionInUrl, a.flowType]).toEqual([true, true, true, 'implicit'])
  })

  it('前から保存されているログインを、そのまま読む（ログアウトにならない）', async () => {
    // ブラウザの代わり。localStorage に、前の版が保存したのと同じ名前・形でログインを置いておく
    const store = new Map<string, string>()
    const localStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => { store.set(k, v) },
      removeItem: (k: string) => { store.delete(k) },
    }
    vi.stubGlobal('localStorage', localStorage)
    vi.stubGlobal('window', { localStorage, location: { href: 'https://pomo-slime.example/' }, addEventListener() {}, removeEventListener() {} })
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} })
    const expiresAt = Math.floor(Date.now() / 1000) + 3600
    store.set('sb-abcdefghijklmnop-auth-token', JSON.stringify({
      access_token: 'saved-token', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: expiresAt,
      user: { id: 'u1', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' },
    }))
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('通信しないはず')))

    const { createAuthClient } = await import('./supabase')
    const { AuthClient } = await import('@supabase/auth-js')
    const { auth } = createAuthClient(AuthClient, 'https://abcdefghijklmnop.supabase.co', 'anon-key')
    const { data } = await auth.getSession()
    expect(data.session?.access_token).toBe('saved-token')
    await auth.stopAutoRefresh()
  })
})
