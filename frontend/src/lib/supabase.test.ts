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
