import { describe, expect, it } from 'vitest'
import { THEME_SCENES, windowArt } from './themes'
import { THEMES } from '../components/RoomSettings'

describe('部屋のテーマ', () => {
  it('どのテーマにも中身がある', () => {
    THEMES.forEach(t => expect(THEME_SCENES[t.id], t.id).toBeTruthy())
  })
  for (const [id, scene] of Object.entries(THEME_SCENES)) {
    it(`${id}: 景色は20×12、窓は24×16`, () => {
      expect(scene.view.rows).toHaveLength(12)
      scene.view.rows.forEach((r, i) => expect(r.length, `${i}行目`).toBe(20))
      const w = windowArt(scene.view)
      expect(w.rows).toHaveLength(16)
      w.rows.forEach(r => expect(r.length).toBe(24))
    })
    it(`${id}: 絵に使う文字には全部色がある`, () => {
      const w = windowArt(scene.view)
      for (const art of [w, scene.decor]) {
        const width = art.rows[0].length
        art.rows.forEach(r => expect(r.length).toBe(width))
        new Set(art.rows.join('').replace(/\./g, '')).forEach(ch => expect(art.colors[ch], ch).toBeTruthy())
      }
    })
  }
})
