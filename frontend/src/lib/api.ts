// 認証トークンを保持するモジュール変数
let _token = ''

export function setAuthToken(token: string) {
  _token = token
}

export function apiFetch(url: string, options?: RequestInit): Promise<Response> {
  return fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(_token ? { Authorization: `Bearer ${_token}` } : {}),
      ...options?.headers,
    },
  })
}

// サーバーが返すエラーコード（backend/handler/errors.go）→ 画面に出す理由
const ERROR_MESSAGES: Record<string, string> = {
  not_owned:            'まだ選べません（集中した回数で増えます）',
  pet_not_now:          '触れ合えるのは、集中を終えたあとの休憩中です',
  pomodoro_not_started: '開始が記録されていないため、今回は数えられませんでした',
  pomodoro_too_early:   'まだ時間が経っていないため、今回は数えられませんでした',
  invalid_input:        '入力が正しくありません',
  too_many:             '送れる数を超えました。少し時間をおいてから送ってください',
  forbidden:            'この画面は管理者だけが見られます',
  not_found:            '見つかりませんでした',
  unauthorized:         'ログインし直してください',
  internal:             'サーバーでエラーが起きました',
  network:              '通信に失敗しました。電波を確かめてください',
}

/** APIが失敗したときのエラー。message はそのまま画面に出せる日本語 */
export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string) {
    super(ERROR_MESSAGES[code] ?? ERROR_MESSAGES.internal)
    this.status = status
    this.code = code
  }
}

/**
 * apiFetch して JSON を返す。失敗（通信エラー・4xx・5xx）なら ApiError を投げる。
 * 以前は r.json() をそのまま呼んでいたため、エラー時に例外が握りつぶされたり、
 * エラー文字列が画面のデータとして入ったりしていた。
 */
export async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await apiFetch(url, options)
  } catch {
    throw new ApiError(0, 'network')
  }
  if (res.ok) return res.json() as Promise<T>
  if (res.status === 401) throw new ApiError(401, 'unauthorized')
  const body = await res.json().catch(() => null) as { error?: string } | null
  throw new ApiError(res.status, body?.error ?? 'internal')
}

// ─── 画面への通知（App が受け取ってトーストを出す） ───
const NOTIFY_EVENT = 'pomo:notify'

export function notify(message: string) {
  window.dispatchEvent(new CustomEvent(NOTIFY_EVENT, { detail: message }))
}

/** エラーを通知に出す。ApiError 以外は汎用の文言にする */
export function notifyError(e: unknown) {
  notify(`⚠ ${e instanceof ApiError ? e.message : ERROR_MESSAGES.internal}`)
}

export function onNotify(cb: (message: string) => void): () => void {
  const h = (e: Event) => cb((e as CustomEvent<string>).detail)
  window.addEventListener(NOTIFY_EVENT, h)
  return () => window.removeEventListener(NOTIFY_EVENT, h)
}
