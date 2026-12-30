// ブラウザの通知（#316）。
// Android の Chrome などでは、通知の許可は「許可」にできるのに、ページから new Notification(...) を呼ぶと
// 「Illegal constructor. Use ServiceWorkerRegistration.showNotification() instead.」の例外になる。
// 以前はこの例外で集中の終わりの処理が止まり、その回が記録されなかった。ここで包んで、通知だけあきらめる。
import { readLocal, writeLocal } from './storage'

// この端末では new Notification が使えないと分かったら覚えておく（設定タブで「許可する」を出さないため）
const UNUSABLE_KEY = 'pomo-slime:notification-unusable'

export type NotifySupport = 'ok' | 'unsupported'

function markUnusable() {
  writeLocal(UNUSABLE_KEY, '1')
}

/** new Notification が「作れない」ことを示す例外か（Android の Chrome は TypeError を出す） */
function isConstructorUnusable(e: unknown): boolean {
  return e instanceof TypeError || (e instanceof Error && e.name === 'TypeError')
}

/**
 * この端末で、ページから通知を出せるか。
 * 許可がまだ（default）かブロック中（denied）のときは、試しに作って例外になるかで見分ける（許可がないので通知は出ない）。
 * 許可済み（granted）のときは試すと本当に通知が出てしまうので試さず、前に失敗したことがあるかだけで決める
 */
export function notifySupport(): NotifySupport {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  if (readLocal(UNUSABLE_KEY) === '1') return 'unsupported'
  if (Notification.permission === 'granted') return 'ok'
  try {
    const probe = new Notification('')
    try { probe.close() } catch { /* 閉じられなくてもよい */ }
  } catch (e) {
    if (isConstructorUnusable(e)) {
      markUnusable()
      return 'unsupported'
    }
  }
  return 'ok'
}

/**
 * 通知を1つ出す。出せなかったら false（例外は外に出さない）。
 * 呼ぶ側は、通知が出たかどうかに関係なく、記録や画面の切りかえを続けてよい
 */
export function showNotification(title: string, options: NotificationOptions): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false
  if (Notification.permission !== 'granted') return false
  if (readLocal(UNUSABLE_KEY) === '1') return false
  try {
    new Notification(title, options)
    return true
  } catch (e) {
    if (isConstructorUnusable(e)) markUnusable()
    return false
  }
}
