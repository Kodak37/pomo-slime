import { createClient, SupabaseClient } from '@supabase/supabase-js'

let _client: SupabaseClient | null = null

export async function initSupabase(): Promise<SupabaseClient> {
  if (_client) return _client
  // デモモード（VITE_DEMO=1）は偽のログインを使う。本番ビルドではこの分岐ごと消える。
  if (import.meta.env.VITE_DEMO === '1') {
    const { createFakeSupabase } = await import('../demo/fakeSupabase')
    _client = createFakeSupabase()
    return _client
  }
  const config = await fetch('/api/config').then(r => r.json())
  _client = createClient(config.supabaseUrl, config.supabaseKey)
  return _client
}

export function getSupabase(): SupabaseClient {
  if (!_client) throw new Error('Supabase not initialized')
  return _client
}
