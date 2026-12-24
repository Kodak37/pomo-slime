import { useState } from 'react'
import { getSupabase } from '../lib/supabase'
import { Icon } from '../art/Icon'

export function AuthPage() {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function signIn(provider: 'google' | 'github') {
    setLoading(true)
    setError(null)
    const { error } = await getSupabase().auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin },
    })
    if (error) {
      setError(error.message)
      setLoading(false)
    }
  }

  return (
    <div className="auth-page">
      {/* ロゴ: 絵文字ではなく本物のスライムを跳ねさせて、どんなアプリかを最初に見せる */}
      <div className="auth-hero">
        <img src="/slime/jump.gif" alt="" className="auth-slime" width={96} height={96} />
        <h1 className="auth-title">ポモスライム</h1>
        <p className="auth-tagline">集中すると、スライムが育つ。</p>
      </div>

      {/* しくみを3行で（面接官や初めての人がログイン前に分かるように） */}
      <ol className="auth-steps">
        <li><Icon name="timer" />世話を選んで、25分集中する</li>
        <li><Icon name="bowl" />最後まで集中すると、スライムの世話ができる</li>
        <li><Icon name="sleep" />しばらく会えないと、とけてしまう（世話ですぐ戻る）</li>
      </ol>

      {/* ログインカード */}
      <div className="pixel-box auth-card">
        <div className="auth-card-title">ログインして始めよう</div>
        <div className="auth-buttons">
          <button onClick={() => signIn('google')} disabled={loading} className="pixel-btn auth-btn is-google">
            Googleでログイン
          </button>
          <button onClick={() => signIn('github')} disabled={loading} className="pixel-btn auth-btn is-github">
            GitHubでログイン
          </button>
        </div>
        {loading && <div className="auth-msg">リダイレクト中…</div>}
        {error && <div className="auth-msg is-error" role="alert">{error}</div>}
      </div>

      <p className="auth-note">ログインすると、スライムと記録がどの端末でも続きから使えます</p>
    </div>
  )
}
