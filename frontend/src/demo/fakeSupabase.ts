// デモモード専用の、Supabase Auth の最小限の偽物。
// URLに ?demo=logged-out を付けるとログイン前の画面になる。
import type { Session } from '@supabase/auth-js'
import type { SupabaseAuth } from '../lib/supabase'

export function createFakeSupabase(): SupabaseAuth {
  const loggedOut = new URLSearchParams(window.location.search).get('demo') === 'logged-out'
  let session: Session | null = loggedOut ? null : ({
    access_token: 'demo-token', refresh_token: 'demo', expires_in: 3600, token_type: 'bearer',
    user: { id: 'demo-user', aud: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: '' },
  } as Session)
  const listeners: Array<(event: string, s: Session | null) => void> = []
  let refreshed = 0

  const auth = {
    getSession: async () => ({ data: { session }, error: null }),
    onAuthStateChange: (cb: (event: string, s: Session | null) => void) => {
      listeners.push(cb)
      return { data: { subscription: { unsubscribe() {} } } }
    },
    // トークンの取り直し（#256）。仮サーバーの ?fail=done-401 は、はじめのトークン（demo-token）だけを断る
    refreshSession: async () => {
      if (!session) return { data: { session: null, user: null }, error: { message: 'ログインしていません' } }
      session = { ...session, access_token: `demo-token-${++refreshed}` }
      listeners.forEach(cb => cb('TOKEN_REFRESHED', session))
      return { data: { session, user: session.user }, error: null }
    },
    signInWithOAuth: async () => ({ data: {}, error: { message: 'デモモードではログインできません' } }),
    signOut: async () => { session = null; listeners.forEach(cb => cb('SIGNED_OUT', null)); return { error: null } },
  }
  return { auth } as unknown as SupabaseAuth
}
