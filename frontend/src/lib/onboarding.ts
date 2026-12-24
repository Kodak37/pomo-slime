// 初めての人向けの案内（#69）を見たかどうか。この端末に保存する
const KEY = 'pomo-slime:onboarded'

export function hasSeenOnboarding(): boolean {
  return localStorage.getItem(KEY) === '1'
}

export function markOnboardingSeen() {
  localStorage.setItem(KEY, '1')
}
