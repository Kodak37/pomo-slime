import { describe, expect, it } from 'vitest'
import { GUESTS, GUEST_THRESHOLD, guestById, guestHint } from './guests'
import { artSize } from './furniture'

describe('おきゃくさん（#136）', () => {
  it('サーバーと同じ6人がいて、絵の行の長さがそろっている', () => {
    expect(GUESTS.map(g => g.id)).toEqual(['bird', 'cat', 'turtle', 'butterfly', 'ghost', 'snail'])
    for (const g of GUESTS) {
      const { cols } = artSize(g.art)
      for (const row of g.art.rows) expect(row.length, g.id).toBe(cols)
      for (const ch of g.art.rows.join('')) if (ch !== '.') expect(g.art.colors[ch], `${g.id}: ${ch}`).toBeTruthy()
    }
  })
  it('今日あと何回で来るかを、1回以上集中した日だけ出す', () => {
    expect(GUEST_THRESHOLD).toBe(3)
    expect(guestHint(0, undefined)).toBeUndefined()
    expect(guestHint(1, undefined)).toBe('きょう あと2回で おきゃくさんが来るかも')
    expect(guestHint(2, undefined)).toBe('きょう あと1回で おきゃくさんが来るかも')
    expect(guestHint(3, 'cat')).toBeUndefined()
    expect(guestById('cat')?.name).toBe('ねこ')
    expect(guestById('dragon')).toBeUndefined()
  })
})
