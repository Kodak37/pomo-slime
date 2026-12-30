/// <reference types="node" />
// vitest 5 から node の型が自動で入らなくなったので、node:fs などを使うテストはここで読み込む（#286）
import { describe, expect, it } from 'vitest'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { SPRITES } from './slimeSprites'
import { FORM_BOOK, slimeArtFor } from './slimeArt'

describe('スライムの1枚絵（#97）', () => {
  it('画面で使う絵はすべて1枚絵とコマのデータがある', () => {
    const used = new Set<string>()
    for (const { form } of FORM_BOOK) {
      for (const moving of [false, true]) used.add(slimeArtFor(form, moving).sprite)
    }
    used.add('idle')
    for (const name of used) {
      const meta = SPRITES[name]
      expect(meta, name).toBeDefined()
      expect(meta.dy).toHaveLength(meta.frames)
      expect(existsSync(resolve(__dirname, '../../public/slime/sprites', `${name}.png`)), name).toBe(true)
    }
  })

  it('ジャンプでは頭が上下に動く（帽子もその分動かす）', () => {
    const dy = SPRITES.jump.dy
    expect(Math.min(...dy)).toBeLessThanOrEqual(-3)
    expect(dy[0]).toBe(0)
    expect(dy[dy.length - 1]).toBe(0)
  })

  it('話しかけても今の姿の絵のまま（元の見た目に戻らない）', () => {
    expect(slimeArtFor('muscle', false).sprite).toBe('form-muscle')
    expect(slimeArtFor('hungry', true).sprite).toBe('form-hungry')
  })
})
