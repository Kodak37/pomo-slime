// 画面の一部（ずかん・きせかえなど）は、開いたときに別ファイルを読み込む（React.lazy）。
// 新しい版を出すとファイル名が変わるので、前の版を開いたままのタブでは読み込みに失敗する（#150）。
// そのときは1回だけページを読み込みなおして、今の版のファイルを取りに行く。
// 短い間に何度も失敗するとき（本当に壊れているとき）は読み込みなおしを繰り返さず、エラーにする
import { readSession, writeSession } from './storage'

const KEY = 'pomo-slime:chunk-reload-at'
const WINDOW_MS = 60_000

export interface ReloadEnv {
  now: () => number
  get: () => string | null
  set: (v: string) => void
  reload: () => void
}

const browserEnv: ReloadEnv = {
  now: () => Date.now(),
  get: () => readSession(KEY),
  set: v => writeSession(KEY, v),
  reload: () => location.reload(),
}

/** 読み込みに失敗したら、1分に1回まで、ページを読み込みなおす */
export function reloadOnFail<T>(load: () => Promise<T>, env: ReloadEnv = browserEnv): () => Promise<T> {
  return () => load().catch(err => {
    const last = Number(env.get() ?? 0)
    if (env.now() - last < WINDOW_MS) throw err
    env.set(String(env.now()))
    env.reload()
    // 読み込みなおすまでの間は、何も出さずに待つ
    return new Promise<T>(() => {})
  })
}
