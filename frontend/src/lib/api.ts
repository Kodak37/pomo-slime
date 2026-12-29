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
  // サーバーが返すコードではなく、pomodoro_too_early の理由が分かったときに画面側で使う（#242）
  pomodoro_restarted_elsewhere: 'ほかの画面で始めなおしたため、この回は数えられませんでした',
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

// ─── 送り直し（#205） ───
// 集中の始め・終わりの送信は、1回失敗するとその回が数えられなくなる。
// Render の起動待ちや電波の切れ目で落ちることがあるので、少し間をあけて送り直す。

/** 送り直してよい失敗か。通信の失敗と 5xx だけ。400・409 など、サーバーが「数えない」と決めたものは送り直さない */
export function isRetryable(e: unknown): boolean {
  return e instanceof ApiError && (e.status === 0 || e.status >= 500)
}

export type RetryOptions = {
  /** 何ミリ秒あけて送り直すか。長さが送り直す回数 */
  delays: number[]
  /** 最初の送信からこれ以上たつなら、もう送り直さない（始めの送信が遅れて届くと、25分の判定がずれるため） */
  withinMs?: number
  /** 送り直す前に呼ぶ（何回目か） */
  onRetry?: (attempt: number) => void
  sleep?: (ms: number) => Promise<void>
  now?: () => number
}

/** fn を呼び、送り直してよい失敗なら delays の間隔で送り直す。だめなら最後のエラーを投げる */
export async function withRetry<T>(fn: () => Promise<T>, opts: RetryOptions): Promise<T> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>(r => setTimeout(r, ms)))
  // ためし用ページは Date を早送りするので、待った時間は performance で測る
  const now = opts.now ?? (() => performance.now())
  const start = now()
  for (let i = 0; ; i++) {
    try {
      return await fn()
    } catch (e) {
      const delay = opts.delays[i]
      if (!isRetryable(e) || delay === undefined) throw e
      if (opts.withinMs !== undefined && now() - start + delay > opts.withinMs) throw e
      await sleep(delay)
      opts.onRetry?.(i + 1)
    }
  }
}

/** 始めの送信の送り直し。サーバーは始めた時刻を「届いた時刻」で記録し、終わりは30秒の余裕で判定するので、20秒までにとどめる */
export const START_RETRY: RetryOptions = { delays: [2_000, 5_000, 10_000], withinMs: 20_000 }
/** 終わりの送信の送り直し。こちらは遅れても判定は変わらない */
export const DONE_RETRY: RetryOptions = { delays: [2_000, 5_000, 15_000] }

/**
 * 開いたときの最初の読み込み（設定・スライム）の送り直し（#213）。
 * Render の無料プランは眠っていると起きるまで時間がかかるので、合わせて30秒ほど待つ。
 * それでもだめなら「もう一度」ボタンを出す
 */
export const LOAD_RETRY: RetryOptions = { delays: [2_000, 5_000, 10_000, 15_000] }
