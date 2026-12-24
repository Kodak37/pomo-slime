import { describe, expect, it } from 'vitest'
import { unlockAt, unlocksFor } from './unlocks'

describe('unlocksFor', () => {
  it('0回は着せ替えとテーマの最初の1つだけ。次は1回目の家具', () => {
    const u = unlocksFor(0)
    expect(u.furniture).toEqual([])
    expect(u.outfits).toEqual([1])
    expect(u.themes).toEqual(['warm'])
    expect(u.next).toEqual({ at: 1, kind: 'furniture', name: '観葉植物' })
  })
  it('10回で家具4つ、次は12回の夜の森', () => {
    const u = unlocksFor(10)
    expect(u.furniture).toHaveLength(4)
    expect(u.next?.at).toBe(12)
  })
  it('全部解放すると次はない', () => {
    expect(unlocksFor(1000).next).toBeNull()
  })
  it('解放に必要な回数', () => {
    expect(unlockAt('outfit', 2)).toBe(4)
    expect(unlockAt('theme', 'night')).toBe(100)
  })
})
