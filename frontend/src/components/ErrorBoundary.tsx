import { Component, createRef, type ReactNode } from 'react'

// 画面の描画で失敗しても、画面全体を消さずに知らせる（#150）。
// 以前はこれがなく、どこかで失敗すると背景の色だけが残って固まったように見えていた。
// 外側は <main> にして、読み上げで「主な中身」として飛べるようにする（#307）
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  private retryRef = createRef<HTMLButtonElement>()

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch(error: unknown) {
    console.error('画面の表示に失敗しました', error)
  }

  // 失敗した画面になったら「読み込みなおす」にフォーカスを置く。キーボードの人がすぐ押せるように（#307）
  // 開いてすぐ失敗したときは、はじめての表示がこの画面になるので componentDidMount のほうが呼ばれる
  componentDidMount() {
    if (this.state.failed) this.retryRef.current?.focus()
  }

  componentDidUpdate(_: unknown, prev: { failed: boolean }) {
    if (!prev.failed && this.state.failed) this.retryRef.current?.focus()
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <main className="crash">
        <div className="pixel-box crash-box">
          <div role="alert">
            <p className="crash-title">うまく表示できませんでした</p>
            <p className="crash-body">新しい版が出ているかもしれません。読み込みなおすと直ることが多いです。タイマーは止まらずに続きから動きます。</p>
          </div>
          <button ref={this.retryRef} className="pixel-btn timer-main crash-btn" onClick={() => location.reload()}>読み込みなおす</button>
        </div>
      </main>
    )
  }
}
