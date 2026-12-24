import { describe, expect, it } from 'vitest'
import { FURNITURE_ART } from './furniture'

describe('家具のドット絵', () => {
  for (const [id, art] of Object.entries(FURNITURE_ART)) {
    it(`id ${id}: どの行も同じ幅`, () => {
      const w = art.rows[0].length
      art.rows.forEach((r, i) => expect(r.length, `${i}行目`).toBe(w))
    })
    it(`id ${id}: 使っている文字には全部色がある`, () => {
      const used = new Set(art.rows.join('').replace(/\./g, ''))
      used.forEach(ch => expect(art.colors[ch], `「${ch}」の色`).toBeTruthy())
    })
  }
  it('カタログの7種すべてに絵がある', () => {
    expect(Object.keys(FURNITURE_ART).map(Number).sort()).toEqual([1, 2, 3, 4, 5, 6, 7])
  })
})
