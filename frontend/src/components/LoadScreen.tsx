import { useEffect, useRef } from 'react'
import { ApiError } from '../lib/api'

/**
 * 開いたときの読み込み中・読み込めなかったときの画面（#213）。
 * 以前は失敗しても「よみこみ中…」のまま、理由もやりなおす方法も出なかった。
 * 外側は <main> にして、読み上げで「主な中身」として飛べるようにする（#307）。
 * 知らせる役（status・alert）は、中の文に付ける
 */
export function LoadScreen({ error, slow, onRetry }: {
  /** 送り直してもだめだったときのエラー。あれば「もう一度」を出す */
  error?: unknown
  /** 1回目が失敗して送り直している間 */
  slow?: boolean
  onRetry?: () => void
}) {
  const retryRef = useRef<HTMLButtonElement>(null)
  const failed = !!error
  // 失敗した画面を開いたら「もう一度」にフォーカスを置く。キーボードの人がすぐ押せるように（#307）
  useEffect(() => {
    if (failed) retryRef.current?.focus()
  }, [failed])

  if (error) {
    const reason = error instanceof ApiError && error.code !== 'internal' && error.code !== 'network'
      ? error.message
      : 'サーバーにつながりませんでした。電波を確かめるか、少し待ってからためしてください。'
    return (
      <main className="crash">
        <div className="pixel-box crash-box">
          <div role="alert">
            <p className="crash-title">よみこめませんでした</p>
            <p className="crash-body">{reason}</p>
          </div>
          <button ref={retryRef} className="pixel-btn timer-main crash-btn" onClick={onRetry}>もう一度</button>
        </div>
      </main>
    )
  }
  return (
    <main className="load-screen">
      <div className="load-text" role="status">よみこみ中…</div>
      {slow && <div className="load-sub" role="status">サーバーを起こしています。少し時間がかかることがあります</div>}
    </main>
  )
}
