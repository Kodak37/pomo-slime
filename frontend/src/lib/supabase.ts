import { createClient, SupabaseClient } from '@supabase/supabase-js'
import { ApiError, setTokenRefresher } from './api'

let _client: SupabaseClient | null = null

/**
 * ログインに使う設定をサーバーから取る。失敗したら ApiError を投げる（#213）。
 * 以前は失敗を受け止めておらず、起動待ちなどで1回落ちると「よみこみ中…」のまま止まっていた
 */
async function loadConfig(): Promise<{ supabaseUrl: string; supabaseKey: string }> {
  let res: Response
  try {
    res = await fetch('/api/config')
  } catch {
    throw new ApiError(0, 'network')
  }
  if (!res.ok) throw new ApiError(res.status, 'internal')
  const config = await res.json().catch(() => null) as { supabaseUrl?: string; supabaseKey?: string } | null
  // 起動中の中継が HTML を返したときなど。送り直せば直ることがあるので 5xx として扱う
  if (!config?.supabaseUrl || !config.supabaseKey) throw new ApiError(502, 'internal')
  return { supabaseUrl: config.supabaseUrl, supabaseKey: config.supabaseKey }
}

/**
 * 送ったトークン（used）がサーバーに断られたとき（401）に、新しいトークンを取る（#256）。
 * getSession() は、トークンが切れている（切れかけている）と取り替えてから返す。
 * 返ってきたのが送ったものと同じなら、こちらの時計ではまだ切れていないことになっているので、強く取り替える。
 * ログインそのものが切れていれば null（「ログインし直してください」を出す）
 */
export async function freshAccessToken(sb: Pick<SupabaseClient, 'auth'>, used: string): Promise<string | null> {
  const { data } = await sb.auth.getSession()
  const s = data.session
  if (!s) return null
  if (s.access_token !== used) return s.access_token
  const { data: refreshed, error } = await sb.auth.refreshSession()
  if (error) return null
  return refreshed.session?.access_token ?? null
}

/** 失敗したら投げる。成功するまで結果は覚えないので、もう一度呼べばやりなおす */
export async function initSupabase(): Promise<SupabaseClient> {
  if (_client) return _client
  const config = await loadConfig()
  // デモモード（VITE_DEMO=1）は偽のログインを使う。設定は仮サーバーから取る（?fail=config で失敗を試せる）。
  // 本番ビルドではこの分岐ごと消える。
  if (import.meta.env.VITE_DEMO === '1') {
    const { createFakeSupabase } = await import('../demo/fakeSupabase')
    const fake = createFakeSupabase()
    _client = fake
    setTokenRefresher(used => freshAccessToken(fake, used))
    return _client
  }
  const client = createClient(config.supabaseUrl, config.supabaseKey)
  _client = client
  setTokenRefresher(used => freshAccessToken(client, used))
  return _client
}

export function getSupabase(): SupabaseClient {
  if (!_client) throw new Error('Supabase not initialized')
  return _client
}
