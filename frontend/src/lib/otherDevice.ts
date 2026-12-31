// 別の端末（PCとスマホなど）で同時に集中しているかを見分ける（#242）。
// サーバーは「はじめる」を押すたびに開始を上書きする（リセットしてやり直せるように）。そのため、
// PCで集中している途中にスマホで「はじめる」を押すと、PCの回は終わっても「まだ時間が足りない」で数えられなかった。
// このブラウザで最後に始めた回の開始時刻（サーバーの返事）を覚えておき、サーバーの進行中の回と比べる。
// 同じブラウザの別のタブとは localStorage を共有するので、ほかのタブで始めた回は「ほかの端末」にならない（#239）
import { localStore } from './storage'

/** このブラウザで最後にサーバーへ記録した開始時刻（/api/pomodoro/start の startedAt） */
export const SERVER_START_KEY = 'pomo-slime:server-start'

type Store = Pick<Storage, 'getItem' | 'setItem'>

export function rememberStart(startedAt: string, storage: Store = localStore) {
  storage.setItem(SERVER_START_KEY, startedAt)
}

export function lastStart(storage: Store = localStore): string | null {
  return storage.getItem(SERVER_START_KEY)
}

/** 2つの開始時刻が同じ回か。文字列の書き方がちがっても、同じ時刻なら同じとみなす */
function sameTime(a: string, b: string): boolean {
  const ta = Date.parse(a), tb = Date.parse(b)
  return Number.isFinite(ta) && ta === tb
}

/**
 * サーバーに、このブラウザで始めたのではない進行中の回があり、まだ予定の時間内か。
 * true のとき「はじめる」を押すと、その回を上書きして数えられなくしてしまう
 */
export function runningElsewhere(
  serverStartedAt: string | null | undefined,
  plannedMin: number | null | undefined,
  localStartedAt: string | null,
  now: number,
): boolean {
  if (!serverStartedAt || !plannedMin) return false
  if (localStartedAt && sameTime(serverStartedAt, localStartedAt)) return false
  const start = Date.parse(serverStartedAt)
  if (!Number.isFinite(start)) return false
  return now < start + plannedMin * 60_000
}

/**
 * 終わりの送信が「まだ時間が足りない」で断られたとき、ほかの端末で始めなおされたのが理由か。
 * 取り直したスライムの開始時刻が、このブラウザで始めた回とちがえば、ほかの端末で上書きされている
 */
export function restartedElsewhere(serverStartedAt: string | null | undefined, localStartedAt: string | null): boolean {
  if (!serverStartedAt || !localStartedAt) return false
  return !sameTime(serverStartedAt, localStartedAt)
}

/**
 * やめた（リセットした）回の開始を、サーバーで消してよいか（#328）。
 * サーバーの進行中の回がこのブラウザで始めた回なら、その開始時刻（サーバーの返事の文字列のまま）を返す。
 * ほかの端末で始めなおした回や、もう数えた・消した回なら null（送らない）
 */
export function ownStartToCancel(serverStartedAt: string | null | undefined, localStartedAt: string | null): string | null {
  if (!serverStartedAt || !localStartedAt) return null
  return sameTime(serverStartedAt, localStartedAt) ? localStartedAt : null
}
