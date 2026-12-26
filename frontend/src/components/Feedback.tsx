import { useEffect, useState } from 'react'
import { ApiError, apiJson } from '../lib/api'

// ひとこと送る（#154）: 感想や不具合を、アプリの中から送る。GitHub を知らない友達でも送れるように。
// 管理者（サーバーの環境変数 ADMIN_EMAILS の人）には、届いた声の一覧も出す

const KINDS = [
  { id: 'bug',   label: 'ふぐあい' },
  { id: 'idea',  label: 'こうしてほしい' },
  { id: 'other', label: 'そのほか' },
] as const
type Kind = typeof KINDS[number]['id']
export const FEEDBACK_MAX = 1000 // backend/model/feedback.go と同じ

export function FeedbackForm() {
  const [kind, setKind] = useState<Kind>('idea')
  const [message, setMessage] = useState('')
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle')
  const [error, setError] = useState('')
  const length = [...message].length
  const tooLong = length > FEEDBACK_MAX
  const empty = message.trim() === ''

  async function send() {
    if (empty || tooLong || state === 'sending') return
    setState('sending')
    setError('')
    try {
      await apiJson('/api/feedback', { method: 'POST', body: JSON.stringify({ kind, message, page: 'せってい' }) })
      setMessage('')
      setState('sent')
    } catch (e) {
      setError(e instanceof ApiError ? e.message : '送れませんでした')
      setState('idle')
    }
  }

  return (
    <section className="pixel-box settings-card">
      <h2 className="settings-title">ひとこと送る</h2>
      <div className="settings-help">使ってみて思ったこと、こまったこと、こうしてほしいことを送れます。作っている人がぜんぶ読みます</div>
      {state === 'sent' ? (
        <div className="fb-sent" role="status">
          <p>とどきました。ありがとう！</p>
          <button onClick={() => setState('idle')} className="pixel-btn settings-switch">もうひとつ送る</button>
        </div>
      ) : (
        <div className="fb-form">
          <div className="fb-kinds" role="radiogroup" aria-label="なにについて">
            {KINDS.map(k => (
              <button key={k.id} role="radio" aria-checked={kind === k.id} onClick={() => setKind(k.id)}
                className={`pixel-btn fb-kind${kind === k.id ? ' is-on' : ''}`}>{k.label}</button>
            ))}
          </div>
          <textarea value={message} onChange={e => setMessage(e.target.value)} rows={4} className="fb-text"
            aria-label="送ることば" placeholder={kind === 'bug' ? '例: ずかんを開くと画面が固まった' : '例: 帽子をもっと増やしてほしい'} />
          <div className="fb-foot">
            <span className={`fb-count${tooLong ? ' is-over' : ''}`}>{length} / {FEEDBACK_MAX}</span>
            <button onClick={send} disabled={empty || tooLong || state === 'sending'} className="pixel-btn timer-main fb-send">
              {state === 'sending' ? '送っています…' : '送る'}
            </button>
          </div>
          {error && <div className="fb-error" role="alert">{error}</div>}
        </div>
      )}
    </section>
  )
}

interface FeedbackItem {
  id: number; name: string; kind: Kind; message: string; userAgent: string; done: boolean; createdAt: string
}

/** 届いた声（管理者だけ）。管理者でなければ何も出さない */
export function FeedbackInbox() {
  const [items, setItems] = useState<FeedbackItem[] | null>(null)
  useEffect(() => {
    apiJson<FeedbackItem[]>('/api/admin/feedback').then(setItems).catch(() => setItems(null))
  }, [])
  if (!items) return null

  async function toggle(it: FeedbackItem) {
    await apiJson(`/api/admin/feedback/${it.id}/done`, { method: 'POST', body: JSON.stringify({ done: !it.done }) }).catch(() => null)
    setItems(list => list?.map(x => x.id === it.id ? { ...x, done: !x.done } : x) ?? null)
  }

  const open = items.filter(i => !i.done).length
  return (
    <section className="pixel-box settings-card">
      <h2 className="settings-title">とどいた声 <span className="fb-open">まだ {open} 件</span></h2>
      {items.length === 0 && <div className="settings-help">まだ届いていません</div>}
      <ul className="fb-list">
        {items.map(it => (
          <li key={it.id} className={`fb-item${it.done ? ' is-done' : ''}`}>
            <div className="fb-item-head">
              <span className="fb-tag">{KINDS.find(k => k.id === it.kind)?.label ?? it.kind}</span>
              <span>{it.name || 'だれか'}</span>
              <span className="fb-date">{new Date(it.createdAt).toLocaleString('ja-JP', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
            </div>
            <p className="fb-msg">{it.message}</p>
            <button onClick={() => toggle(it)} className="pixel-btn btn-ghost fb-done">{it.done ? 'もどす' : '対応した'}</button>
          </li>
        ))}
      </ul>
    </section>
  )
}
