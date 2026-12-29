import { describe, expect, it } from 'vitest'
import { GUESTS, GUEST_MINUTES, guestById, guestHint } from './guests'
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
  it('今日あと何分で来るかを、集中した日だけ出す（25分×3回＝75分、#265）', () => {
    expect(GUEST_MINUTES).toBe(75)
    expect(guestHint(0, undefined)).toBeUndefined()
    expect(guestHint(25, undefined)).toBe('おきゃくさんまで きょう あと50分')
    expect(guestHint(50, undefined)).toBe('おきゃくさんまで きょう あと25分')
    // 5分を3回では、まだ来ない
    expect(guestHint(15, undefined)).toBe('おきゃくさんまで きょう あと60分')
    expect(guestHint(75, undefined)).toBeUndefined()
    expect(guestHint(75, 'cat')).toBeUndefined()
    expect(guestById('cat')?.name).toBe('ねこ')
    expect(guestById('dragon')).toBeUndefined()
  })
})
