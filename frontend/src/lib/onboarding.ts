// 初めての人向けの案内（#69）を見たかどうか。この端末に保存する
import { readLocal, writeLocal } from './storage'
const KEY = 'pomo-slime:onboarded'

export function hasSeenOnboarding(): boolean {
  return readLocal(KEY) === '1'
}

export function markOnboardingSeen() {
  writeLocal(KEY, '1')
}
