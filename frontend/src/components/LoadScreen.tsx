import { ApiError } from '../lib/api'

/**
 * 開いたときの読み込み中・読み込めなかったときの画面（#213）。
 * 以前は失敗しても「よみこみ中…」のまま、理由もやりなおす方法も出なかった
 */
export function LoadScreen({ error, slow, onRetry }: {
  /** 送り直してもだめだったときのエラー。あれば「もう一度」を出す */
  error?: unknown
  /** 1回目が失敗して送り直している間 */
  slow?: boolean
  onRetry?: () => void
}) {
  if (error) {
    const reason = error instanceof ApiError && error.code !== 'internal' && error.code !== 'network'
      ? error.message
      : 'サーバーにつながりませんでした。電波を確かめるか、少し待ってからためしてください。'
    return (
      <div className="crash" role="alert">
        <div className="pixel-box crash-box">
          <p className="crash-title">よみこめませんでした</p>
          <p className="crash-body">{reason}</p>
          <button className="pixel-btn timer-main crash-btn" onClick={onRetry}>もう一度</button>
        </div>
      </div>
    )
  }
  return (
    <div className="load-screen" role="status">
      <div className="load-text">よみこみ中…</div>
      {slow && <div className="load-sub">サーバーを起こしています。少し時間がかかることがあります</div>}
    </div>
  )
}
