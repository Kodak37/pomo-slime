import { describe, expect, it } from 'vitest'
import { ICONS } from './icons'

describe('UIアイコン', () => {
  for (const [name, rows] of Object.entries(ICONS)) {
    it(`${name}: 12×12で、使う文字は # + . だけ`, () => {
      expect(rows).toHaveLength(12)
      rows.forEach((r, i) => {
        expect(r.length, `${i}行目`).toBe(12)
        expect(r).toMatch(/^[#+.]+$/)
      })
    })
  }
})
