import { Component, type ReactNode } from 'react'

// 画面の描画で失敗しても、画面全体を消さずに知らせる（#150）。
// 以前はこれがなく、どこかで失敗すると背景の色だけが残って固まったように見えていた
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error('画面の表示に失敗しました', error)
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="crash" role="alert">
        <div className="pixel-box crash-box">
          <p className="crash-title">うまく表示できませんでした</p>
          <p className="crash-body">新しい版が出ているかもしれません。読み込みなおすと直ることが多いです。タイマーは止まらずに続きから動きます。</p>
          <button className="pixel-btn timer-main crash-btn" onClick={() => location.reload()}>読み込みなおす</button>
        </div>
      </div>
    )
  }
}
