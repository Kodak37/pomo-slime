// 同じブラウザの2つ以上のタブで開いているときのまとめ役（#239）。
// タイマーの状態は localStorage を共有しているので、どのタブも同じ終了時刻に向かって数える。
// 何もしないと全部のタブが「終わった」を送り、2つ目以降は「開始が記録されていない」と断られて、
// 実際には数えられているのに「数えられませんでした」が出ていた。
// ここでは、終わったときに送るタブを1つに決め、送ったタブの結果をほかのタブに伝える。
import { localStore } from './storage'

type LockManagerLike = {
  request(name: string, options: { ifAvailable: boolean }, cb: (lock: unknown) => unknown): Promise<unknown>
}
type StorageLike = Pick<Storage, 'getItem' | 'setItem'>

const MARK_KEY = 'pomo-slime:done-for'
const CHANNEL = 'pomo-slime:done'
/**
 * 送るタブが印（ロック）を持っている時間。裏にあるタブはタイマーが間引かれて数十秒遅れて気づくことがあるので、
 * 送り直し（合わせて20秒ほど）が終わってからも、しばらく持っておく。
 * これより遅れて気づいたタブは自分でも送るが、断られたあと取り直して、増えていれば結果を出す（App の handlePomodoroComplete）
 */
export const HOLD_MS = 90_000

function defaultLocks(): LockManagerLike | undefined {
  return typeof navigator !== 'undefined' ? (navigator as { locks?: LockManagerLike }).locks : undefined
}

/** ロックが使えないブラウザ向け。localStorage に「この終了時刻はもう送った」印を置く */
function claimByMark(endAt: number, storage: StorageLike): boolean {
  try {
    if (storage.getItem(MARK_KEY) === String(endAt)) return false
    storage.setItem(MARK_KEY, String(endAt))
  } catch { /* 保存できなくても、送らないよりは送る */ }
  return true
}

/**
 * この終了時刻（endAt）の「終わった」を、このタブが送ってよいか。
 * 最初に聞いたタブだけ true。navigator.locks（ブラウザがタブの間で1つだけ渡す印）を使い、なければ localStorage の印で決める
 */
export function claimDone(endAt: number, opts: { locks?: LockManagerLike; storage?: StorageLike; holdMs?: number } = {}): Promise<boolean> {
  const locks = 'locks' in opts ? opts.locks : defaultLocks()
  const mark = () => claimByMark(endAt, opts.storage ?? localStore)
  if (!locks) return Promise.resolve(mark())
  const holdMs = opts.holdMs ?? HOLD_MS
  return new Promise(resolve => {
    locks.request(`pomo-slime:done:${endAt}`, { ifAvailable: true }, lock => {
      resolve(lock !== null)
      // 持っている間、ほかのタブは「もう送っている」と分かる
      if (lock !== null) return new Promise<void>(r => setTimeout(r, holdMs))
    }).catch(() => resolve(mark()))
  })
}

export type DoneMessage<T> = { endAt: number; slime: T | null }

// タブを開いている間ずっと聞いておく。終わりが近いタブどうしでは、こちらが「送らない側」と分かる前に
// 結果が届くこともあるので、届いたものを少しだけ覚えておく
let ch: BroadcastChannel | null | undefined
const recent = new Map<number, DoneMessage<unknown>>()
const waiters = new Set<(m: DoneMessage<unknown>) => void>()
function getChannel(): BroadcastChannel | null {
  if (ch !== undefined) return ch
  ch = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(CHANNEL)
  // テスト（Node）で、聞いているだけのチャンネルが終わりを止めないように
  ;(ch as { unref?: () => void } | null)?.unref?.()
  if (ch) ch.onmessage = (e: MessageEvent<DoneMessage<unknown>>) => {
    const m = e.data
    if (typeof m?.endAt !== 'number') return
    recent.set(m.endAt, m)
    if (recent.size > 5) recent.delete(recent.keys().next().value!)
    waiters.forEach(w => w(m))
  }
  return ch
}
/** 早めに聞き始めておく（App を開いたとき） */
export function listenForDone() { getChannel() }

/** 送ったタブから、ほかのタブへ結果を伝える。数えられなかったときは slime を null にする */
export function announceDone<T>(endAt: number, slime: T | null) {
  getChannel()?.postMessage({ endAt, slime } satisfies DoneMessage<T>)
}

/** ほかのタブが送った結果を待つ。来なければ（timeoutMs たつと）undefined */
export function waitForDone<T>(endAt: number, timeoutMs: number): Promise<DoneMessage<T> | undefined> {
  if (!getChannel()) return Promise.resolve(undefined)
  const got = recent.get(endAt)
  if (got) return Promise.resolve(got as DoneMessage<T>)
  return new Promise(resolve => {
    const waiter = (m: DoneMessage<unknown>) => { if (m.endAt === endAt) finish(m as DoneMessage<T>) }
    const finish = (v: DoneMessage<T> | undefined) => { clearTimeout(timer); waiters.delete(waiter); resolve(v) }
    // ためし用ページは Date を早送りするが、setTimeout はふつうの時間で待つ
    const timer = setTimeout(() => finish(undefined), timeoutMs)
    waiters.add(waiter)
  })
}
