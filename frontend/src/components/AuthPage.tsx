import { useState } from 'react'
import { getSupabase } from '../lib/supabase'
import { Icon } from '../art/Icon'
import { formArt } from '../art/slimeArt'
import { GUEST_THRESHOLD } from '../art/guests'
import { slimeColorFilter } from '../lib/slimeColor'
import { SlimeFigure } from './SlimeFigure'

// はじめのスライムの色（デフォルトの着せ替えと同じ緑）。ログインして中に入っても同じ見た目になる
const BASE_FILTER = slimeColorFilter('#4ade80')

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
      {/* ロゴ: アプリの中と同じ自作のドット絵で、どんなアプリかを最初に見せる（#259）。
          真ん中がさいしょの姿（のんびり）、左右が世話で育った姿。以前は最初の素材の GIF で、中に入ると絵が変わっていた */}
      <div className="auth-hero">
        <div className="auth-slimes" aria-hidden="true">
          <SlimeFigure art={formArt('muscle', true)} size={56} filter={BASE_FILTER} className="auth-slime-side" />
          <SlimeFigure art={formArt('nonbiri', true)} size={96} filter={BASE_FILTER} className="auth-slime" />
          <SlimeFigure art={formArt('chubby', true)} size={56} filter={BASE_FILTER} className="auth-slime-side" />
        </div>
        <h1 className="auth-title">ポモスライム</h1>
        <p className="auth-tagline">集中すると、スライムが育つ。</p>
      </div>

      {/* しくみを4行で（面接官や初めての人がログイン前に分かるように）。使い方（Onboarding）と同じ流れ */}
      <ol className="auth-steps">
        <li><Icon name="timer" />世話を選んで、25分集中する</li>
        <li><Icon name="dumbbell" />最近7日の世話で、ムキムキ・ぽっちゃりなどに育つ</li>
        <li><Icon name="log" />見た姿はずかんに残る。{GUEST_THRESHOLD}回集中した日は、おきゃくさんも</li>
        <li><Icon name="sleep" />放っておくと弱るけど、世話ですぐ戻る</li>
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
