// この端末に覚えておく値（localStorage・sessionStorage）の読み書きは、ここだけを通す（#347）。
// ブラウザによっては、保存に触れるだけで例外になる:
// - Chrome で「すべての Cookie をブロック」にしている（localStorage を読むだけで SecurityError）
// - 保存の空きがない（setItem で QuotaExceededError）
// 以前はこの例外で、アプリが開けない（エラーの画面になる）・はじめる で止まることがあった。
// 覚えておけないのは仕方ないので、読めなければ null、書けなければ何もせず、タイマーと世話は使えるようにする。
// ほかのファイルで localStorage・sessionStorage を直接書くと lint で落ちる（.oxlintrc.json）

type Kind = 'localStorage' | 'sessionStorage'

/** 保存の場所。取り出すだけで例外になるブラウザでは null */
function area(kind: Kind): Storage | null {
  try {
    return (globalThis as Record<Kind, Storage | undefined>)[kind] ?? null
  } catch {
    return null
  }
}

function read(kind: Kind, key: string): string | null {
  try {
    return area(kind)?.getItem(key) ?? null
  } catch {
    return null
  }
}

function write(kind: Kind, key: string, value: string) {
  try {
    area(kind)?.setItem(key, value)
  } catch { /* 保存できなくても続ける */ }
}

function remove(kind: Kind, key: string) {
  try {
    area(kind)?.removeItem(key)
  } catch { /* 消せなくても続ける */ }
}

/** この端末に覚えた値。ない・読めないときは null */
export const readLocal = (key: string) => read('localStorage', key)
/** この端末に覚える。保存できないときは何もしない */
export const writeLocal = (key: string, value: string) => write('localStorage', key, value)
/** この端末に覚えた値を消す。消せないときは何もしない */
export const removeLocal = (key: string) => remove('localStorage', key)
/** このタブの間だけ覚えた値。ない・読めないときは null */
export const readSession = (key: string) => read('sessionStorage', key)
/** このタブの間だけ覚える。保存できないときは何もしない */
export const writeSession = (key: string, value: string) => write('sessionStorage', key, value)

/** Storage の形（getItem・setItem）で渡したいところ向け。例外は出さない */
export const localStore: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = { getItem: readLocal, setItem: writeLocal, removeItem: removeLocal }
