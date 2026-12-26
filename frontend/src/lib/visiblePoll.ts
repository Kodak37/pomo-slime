// 画面が見えている間だけ、決まった間隔で fn を呼ぶ（#173）。
// 以前は10秒ごとに、タブが裏にあるときもずっと /api/slime を呼んでいた。開きっぱなしにすると1日に8,000回を超え、
// 無料プランのサーバーが眠れず（Render は月の稼働時間に上限がある）、DBにも重い集計を流し続けていた。
// おなかの減り方は画面側で計算しているので、見ていない間に取り直す必要はない。見えるようになったらすぐ1回取り直す

type DocLike = {
  readonly visibilityState: string
  addEventListener(type: 'visibilitychange', fn: () => void): void
  removeEventListener(type: 'visibilitychange', fn: () => void): void
}

export type Timers = {
  setInterval: (fn: () => void, ms: number) => unknown
  clearInterval: (id: unknown) => void
}

/** 止める関数を返す */
export function startVisiblePolling(fn: () => void, ms: number, doc: DocLike = document, timers: Timers = {
  setInterval: (f, m) => setInterval(f, m),
  clearInterval: id => clearInterval(id as ReturnType<typeof setInterval>),
}): () => void {
  let id: unknown = null
  const start = () => { if (id === null) id = timers.setInterval(fn, ms) }
  const stop = () => { if (id !== null) { timers.clearInterval(id); id = null } }
  const onChange = () => {
    if (doc.visibilityState === 'visible') { fn(); start() } else stop()
  }
  if (doc.visibilityState === 'visible') start()
  doc.addEventListener('visibilitychange', onChange)
  return () => { stop(); doc.removeEventListener('visibilitychange', onChange) }
}
