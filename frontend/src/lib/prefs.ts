// この端末に保存する設定（サーバーには送らない）。設定タブで変えると、開いているほかの画面にもすぐ反映する
import { readLocal, writeLocal } from './storage'

const GOAL_KEY = 'pomo-slime:daily-goal'
const CHANGED = 'pomo:prefs-changed'

export const GOAL_MIN = 1
export const GOAL_MAX = 12
const GOAL_DEFAULT = 4 // ポモドーロ1セット

/** 1日の目標回数（1〜12）。保存がないか壊れていれば4 */
export function getDailyGoal(): number {
  const n = Number(readLocal(GOAL_KEY))
  return Number.isInteger(n) && n >= GOAL_MIN && n <= GOAL_MAX ? n : GOAL_DEFAULT
}

export function setDailyGoal(n: number) {
  const v = Math.min(GOAL_MAX, Math.max(GOAL_MIN, Math.round(n)))
  writeLocal(GOAL_KEY, String(v))
  window.dispatchEvent(new Event(CHANGED))
}

/** 設定が変わったら呼ばれる。戻り値で登録を外す */
export function onPrefsChange(fn: () => void): () => void {
  window.addEventListener(CHANGED, fn)
  return () => window.removeEventListener(CHANGED, fn)
}
