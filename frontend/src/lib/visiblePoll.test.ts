import { describe, expect, it } from 'vitest'
import { startVisiblePolling, type Timers } from './visiblePoll'

function fakeDoc(state: 'visible' | 'hidden') {
  let listener: (() => void) | null = null
  return {
    visibilityState: state as string,
    addEventListener: (_: 'visibilitychange', fn: () => void) => { listener = fn },
    removeEventListener: () => { listener = null },
    set(s: 'visible' | 'hidden') { this.visibilityState = s; listener?.() },
    get listening() { return listener !== null },
  }
}

function fakeTimers() {
  const running = new Map<number, () => void>()
  let next = 1
  const t: Timers & { tick: () => void; count: () => number } = {
    setInterval: fn => { running.set(next, fn); return next++ },
    clearInterval: id => { running.delete(id as number) },
    tick: () => running.forEach(fn => fn()),
    count: () => running.size,
  }
  return t
}

describe('画面が見えている間だけ取り直す（#173）', () => {
  it('見えている間だけ間隔で呼び、裏に回ったら止める。戻ったらすぐ1回呼ぶ', () => {
    const doc = fakeDoc('visible'), timers = fakeTimers()
    let calls = 0
    const stop = startVisiblePolling(() => calls++, 60_000, doc, timers)
    timers.tick()
    expect(calls).toBe(1)
    doc.set('hidden')
    expect(timers.count()).toBe(0)
    timers.tick()
    expect(calls).toBe(1)
    doc.set('visible')
    expect(calls).toBe(2) // 戻った瞬間
    expect(timers.count()).toBe(1)
    stop()
    expect(timers.count()).toBe(0)
    expect(doc.listening).toBe(false)
  })
  it('裏で開かれたときは、見えるまで始めない', () => {
    const doc = fakeDoc('hidden'), timers = fakeTimers()
    let calls = 0
    startVisiblePolling(() => calls++, 60_000, doc, timers)
    expect(timers.count()).toBe(0)
    doc.set('visible')
    expect(calls).toBe(1)
    expect(timers.count()).toBe(1)
  })
})
