import { beforeEach, describe, expect, it } from 'vitest'
import { getDailyGoal, onPrefsChange, setDailyGoal } from './prefs'

// vitest の node 環境には localStorage と window がないので、最小限の代わりを置く
beforeEach(() => {
  const store = new Map<string, string>()
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } },
    window: globalThis,
  })
  if (!('addEventListener' in globalThis)) {
    const t = new EventTarget()
    Object.assign(globalThis, { addEventListener: t.addEventListener.bind(t), removeEventListener: t.removeEventListener.bind(t), dispatchEvent: t.dispatchEvent.bind(t) })
  }
})

describe('1日の目標回数', () => {
  it('保存がなければ4回', () => {
    expect(getDailyGoal()).toBe(4)
  })
  it('1〜12回の範囲に収める', () => {
    setDailyGoal(20); expect(getDailyGoal()).toBe(12)
    setDailyGoal(0);  expect(getDailyGoal()).toBe(1)
  })
  it('変えると通知される', () => {
    let called = 0
    const off = onPrefsChange(() => { called++ })
    setDailyGoal(6)
    off()
    setDailyGoal(7)
    expect(called).toBe(1)
  })
})
