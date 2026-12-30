// ブラウザの通知（#316・#350）。
// Android の Chrome などでは、通知の許可は「許可」にできるのに、ページから new Notification(...) を呼ぶと
// 「Illegal constructor. Use ServiceWorkerRegistration.showNotification() instead.」の例外になる。
// 以前はこの例外で集中の終わりの処理が止まり、その回が記録されなかった（#316）。
// いまは通知を出すためだけの Service Worker（public/sw.js）を登録し、使えるときはそこから通知を出す（#350）。
// Service Worker が使えないブラウザでは、これまでどおり new Notification を試し、だめなら通知だけあきらめる。
import { readLocal, writeLocal } from './storage'

// この端末では new Notification が使えないと分かったら覚えておく（設定タブで「許可する」を出さないため）。
// Service Worker から出せるときは見ない（#350）
const UNUSABLE_KEY = 'pomo-slime:notification-unusable'

export type NotifySupport = 'ok' | 'unsupported'

// Service Worker の様子。none: 使わない・使えない、pending: 登録して動き出すのを待っている、ready: 通知を出せる、failed: 登録できなかった
type SwState = 'none' | 'pending' | 'ready' | 'failed'
let swState: SwState = 'none'
let swRegistration: ServiceWorkerRegistration | null = null

function markUnusable() {
  writeLocal(UNUSABLE_KEY, '1')
}

/** new Notification が「作れない」ことを示す例外か（Android の Chrome は TypeError を出す） */
function isConstructorUnusable(e: unknown): boolean {
  return e instanceof TypeError || (e instanceof Error && e.name === 'TypeError')
}

/** Service Worker から通知を出せる（または、もうすぐ出せる）か */
function swUsable(): boolean {
  return swState === 'pending' || swState === 'ready'
}

/**
 * 通知用の Service Worker（/sw.js）を登録する（#350）。画面の読み込みのあとで1回呼ぶ。
 * 使えないブラウザや、登録に失敗したときは何もしない（例外は外に出さない）
 */
export async function registerNotificationWorker(url = '/sw.js'): Promise<void> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return
  if (typeof window === 'undefined' || !('Notification' in window)) return
  if (typeof ServiceWorkerRegistration === 'undefined' || !('showNotification' in ServiceWorkerRegistration.prototype)) return
  swState = 'pending'
  try {
    await navigator.serviceWorker.register(url, { scope: '/' })
    // register は動き出す前に終わるので、動いている（active な）登録を待つ
    swRegistration = await navigator.serviceWorker.ready
    swState = 'ready'
  } catch {
    swState = 'failed'
    swRegistration = null
  }
}

/** テスト用: Service Worker の様子をもとに戻す */
export function resetNotificationWorkerForTest() {
  swState = 'none'
  swRegistration = null
}

/**
 * この端末で、通知を出せるか。
 * Service Worker から出せるときは「出せる」（許可は設定タブや「はじめる」で聞く、#350）。
 * そうでないときは new Notification が使えるかで決める:
 * 許可がまだ（default）かブロック中（denied）のときは、試しに作って例外になるかで見分ける（許可がないので通知は出ない）。
 * 許可済み（granted）のときは試すと本当に通知が出てしまうので試さず、前に失敗したことがあるかだけで決める
 */
export function notifySupport(): NotifySupport {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  if (swUsable()) return 'ok'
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

/** new Notification で出す。出せなかったら false（例外は外に出さない） */
function showWithConstructor(title: string, options: NotificationOptions): boolean {
  if (readLocal(UNUSABLE_KEY) === '1') return false
  try {
    new Notification(title, options)
    return true
  } catch (e) {
    if (isConstructorUnusable(e)) markUnusable()
    return false
  }
}

/**
 * 通知を1つ出す。出せなかったら false（例外は外に出さない）。
 * Service Worker が動いていればそこから出す（Android の Chrome でも出る、#350）。
 * 呼ぶ側は、通知が出たかどうかに関係なく、記録や画面の切りかえを続けてよい
 */
export function showNotification(title: string, options: NotificationOptions): boolean {
  if (typeof window === 'undefined' || !('Notification' in window)) return false
  if (Notification.permission !== 'granted') return false
  const reg = swState === 'ready' ? swRegistration : null
  if (reg) {
    try {
      // あとで失敗が分かったときは new Notification を試す（パソコンなら出る）
      Promise.resolve(reg.showNotification(title, options)).catch(() => { showWithConstructor(title, options) })
      return true
    } catch {
      return showWithConstructor(title, options)
    }
  }
  return showWithConstructor(title, options)
}
