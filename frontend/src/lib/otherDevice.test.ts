import { describe, expect, it } from 'vitest'
import { runningElsewhere, restartedElsewhere, rememberStart, lastStart, ownStartToCancel } from './otherDevice'

const T0 = Date.parse('2026-12-29T12:00:00.000Z')
const iso = (ms: number) => new Date(ms).toISOString()

describe('runningElsewhere（#242）', () => {
  it('ほかの端末で始めた回が予定の時間内なら true', () => {
    expect(runningElsewhere(iso(T0), 25, null, T0 + 10 * 60_000)).toBe(true)
    expect(runningElsewhere(iso(T0), 25, iso(T0 - 60 * 60_000), T0 + 10 * 60_000)).toBe(true)
  })
  it('このブラウザで始めた回なら false（同じ端末でのリセット→はじめるは確かめない）', () => {
    expect(runningElsewhere(iso(T0), 25, iso(T0), T0 + 10 * 60_000)).toBe(false)
    // サーバーはマイクロ秒まで返すが、同じ時刻なら同じ回
    expect(runningElsewhere('2026-12-29T12:00:00.000123Z', 25, '2026-12-29T12:00:00.000123Z', T0 + 60_000)).toBe(false)
  })
  it('進行中の回がない・予定の時間を過ぎているなら false', () => {
    expect(runningElsewhere(null, null, null, T0)).toBe(false)
    expect(runningElsewhere(undefined, undefined, null, T0)).toBe(false)
    expect(runningElsewhere(iso(T0), 25, null, T0 + 25 * 60_000)).toBe(false)
  })
})

describe('restartedElsewhere（#242）', () => {
  it('サーバーの開始時刻が、このブラウザで始めた回とちがえば true', () => {
    expect(restartedElsewhere(iso(T0 + 60_000), iso(T0))).toBe(true)
  })
  it('同じ回・どちらかが分からないときは false', () => {
    expect(restartedElsewhere(iso(T0), iso(T0))).toBe(false)
    expect(restartedElsewhere(null, iso(T0))).toBe(false)
    expect(restartedElsewhere(iso(T0), null)).toBe(false)
  })
})

describe('rememberStart / lastStart', () => {
  it('覚えた開始時刻を読める', () => {
    const m = new Map<string, string>()
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } }
    expect(lastStart(store)).toBe(null)
    rememberStart(iso(T0), store)
    expect(lastStart(store)).toBe(iso(T0))
  })
})

describe('ownStartToCancel（#328）', () => {
  it('このブラウザで始めた回なら、覚えている開始時刻をそのまま返す', () => {
    expect(ownStartToCancel('2026-12-29T12:00:00.000123Z', '2026-12-29T12:00:00.000123Z')).toBe('2026-12-29T12:00:00.000123Z')
  })
  it('ほかの端末で始めなおした回・進行中の回がない・始めた記録がないなら null', () => {
    expect(ownStartToCancel(iso(T0 + 60_000), iso(T0))).toBeNull()
    expect(ownStartToCancel(null, iso(T0))).toBeNull()
    expect(ownStartToCancel(iso(T0), null)).toBeNull()
  })
})
