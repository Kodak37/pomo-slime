import type { AuthClient } from '@supabase/auth-js'
import { ApiError, setTokenRefresher } from './api'

/**
 * このアプリが Supabase で使うのはログインだけ（#353）。
 * 以前は supabase-js の createClient で、使わない DB・ファイル置き場・リアルタイムの部品まで最初に読みこんでいた。
 * いまはログインの部品（auth-js）だけを作り、App や AuthPage からは前と同じ `sb.auth.…` で呼べる形にしている
 */
export type SupabaseAuth = { auth: InstanceType<typeof AuthClient> }

let _client: SupabaseAuth | null = null

/**
 * ログインの保存先（localStorage のキー）。supabase-js の createClient が決めていたのと同じ名前にする。
 * **変えると、本番でログインしている人が全員ログアウトになる**（#353）
 */
export function authStorageKey(supabaseUrl: string): string {
  return `sb-${new URL(supabaseUrl).hostname.split('.')[0]}-auth-token`
}

/** ログインの部品を作る。設定は createClient が auth に渡していたものと同じ（#353） */
export function createAuthClient(Client: typeof AuthClient, supabaseUrl: string, supabaseKey: string): SupabaseAuth {
  // createClient と同じく、末尾に / を付けてから auth/v1 をつなぐ
  const base = supabaseUrl.endsWith('/') ? supabaseUrl : `${supabaseUrl}/`
  const auth = new Client({
    url: new URL('auth/v1', base).href,
    headers: { Authorization: `Bearer ${supabaseKey}`, apikey: supabaseKey },
    storageKey: authStorageKey(supabaseUrl),
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true,
    flowType: 'implicit',
  })
  return { auth }
}

/** ログインの部品は別のファイルにして、設定の取得と同時に読みこむ。読めなければ送り直してよい失敗にする */
async function loadAuthClient(): Promise<typeof AuthClient> {
  try {
    return (await import('@supabase/auth-js')).AuthClient
  } catch {
    throw new ApiError(0, 'network')
  }
}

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
export async function freshAccessToken(sb: SupabaseAuth, used: string): Promise<string | null> {
  const { data } = await sb.auth.getSession()
  const s = data.session
  if (!s) return null
  if (s.access_token !== used) return s.access_token
  const { data: refreshed, error } = await sb.auth.refreshSession()
  if (error) return null
  return refreshed.session?.access_token ?? null
}

/** 失敗したら投げる。成功するまで結果は覚えないので、もう一度呼べばやりなおす */
export async function initSupabase(): Promise<SupabaseAuth> {
  if (_client) return _client
  // デモモードでは使わないので読みこまない
  const authClient = import.meta.env.VITE_DEMO === '1' ? null : loadAuthClient()
  authClient?.catch(() => {}) // 設定の取得が先に失敗したときに「受け止めていない失敗」にしない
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
  const client = createAuthClient(await authClient!, config.supabaseUrl, config.supabaseKey)
  _client = client
  setTokenRefresher(used => freshAccessToken(client, used))
  return _client
}

export function getSupabase(): SupabaseAuth {
  if (!_client) throw new Error('Supabase not initialized')
  return _client
}
