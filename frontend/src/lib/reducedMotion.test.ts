import { describe, expect, it } from 'vitest'
import { prefersReducedMotion, watchReducedMotion } from './reducedMotion'

// 決まった問い合わせにだけ答える matchMedia の代わり。set で設定を切りかえると change を知らせる
function fakeMatchMedia(initial: boolean) {
  let matches = initial
  const listeners = new Set<() => void>()
  const queries: string[] = []
  const mm = (q: string) => {
    queries.push(q)
    return {
      get matches() { return matches },
      addEventListener: (_: 'change', fn: () => void) => { listeners.add(fn) },
      removeEventListener: (_: 'change', fn: () => void) => { listeners.delete(fn) },
    }
  }
  const set = (v: boolean) => { matches = v; listeners.forEach(fn => fn()) }
  return { mm, set, queries, listeners }
}

describe('動きを減らす設定', () => {
  it('設定が入っていれば true、なければ false', () => {
    expect(prefersReducedMotion(fakeMatchMedia(true).mm)).toBe(true)
    expect(prefersReducedMotion(fakeMatchMedia(false).mm)).toBe(false)
  })
  it('prefers-reduced-motion: reduce を問い合わせる', () => {
    const f = fakeMatchMedia(false)
    prefersReducedMotion(f.mm)
    expect(f.queries).toEqual(['(prefers-reduced-motion: reduce)'])
  })
  it('matchMedia が読めない環境では false（いつもどおり動く）', () => {
    expect(prefersReducedMotion(null)).toBe(false)
  })
  it('途中で変えると知らせ、止めたあとは知らせない', () => {
    const f = fakeMatchMedia(false)
    const got: boolean[] = []
    const off = watchReducedMotion(v => got.push(v), f.mm)
    f.set(true)
    f.set(false)
    off()
    f.set(true)
    expect(got).toEqual([true, false])
    expect(f.listeners.size).toBe(0)
  })
})
