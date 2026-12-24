import { describe, expect, it } from 'vitest'
import { ITEM_ART } from './items'

describe('アイテムのドット絵', () => {
  for (const [name, art] of Object.entries(ITEM_ART)) {
    it(`${name}: 行の幅がそろい、使う文字に色がある`, () => {
      const w = art.rows[0].length
      art.rows.forEach((r, i) => expect(r.length, `${i}行目`).toBe(w))
      new Set(art.rows.join('').replace(/\./g, '')).forEach(ch => expect((art.colors as Record<string, string>)[ch], ch).toBeTruthy())
    })
  }
})
