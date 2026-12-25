import { describe, expect, it } from 'vitest'
import { COLOR_PARTS, HAT_PARTS, STAR_PARTS, lookOf } from './look'

describe('look（#121）', () => {
  it('部位の id から色と帽子を組み立てる（青いからだ・赤い星・おうかん）', () => {
    expect(lookOf(2, 6, 5)).toMatchObject({ bodyColor: '#60a5fa', starColor: '#ef4444', hatType: 'crown' })
  })
  it('星0はもとのきいろ、あたま0は帽子なし', () => {
    expect(lookOf(1, 0, 0)).toMatchObject({ starColor: '', hatType: 'none' })
  })
  it('星の色はもとのきいろとからだの色、あたまはなしと帽子6つ', () => {
    expect(STAR_PARTS.length).toBe(COLOR_PARTS.length + 1)
    expect(HAT_PARTS.map(h => h.hatType)).toEqual(['none', 'crown', 'santa', 'helmet', 'ribbon', 'leaf', 'catears'])
  })
})
