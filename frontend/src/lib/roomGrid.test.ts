import { describe, expect, it } from 'vitest'
import { CELL_H, CELL_W, GRID_ROWS, snapSize, snapX, snapY } from './roomGrid'

describe('部屋のマス目', () => {
  it('壁と床の境目（65%）がマスの線になっている', () => {
    expect((0.65 * GRID_ROWS) % 1).toBe(0)
  })
  it('左端を一番近いマスの線にそろえる', () => {
    expect(snapX(7, 10)).toBeCloseTo(CELL_W)       // 6.25
    expect(snapX(9.5, 10)).toBeCloseTo(CELL_W * 2) // 12.5
  })
  it('右にはみ出さない', () => {
    expect(snapX(99, 10)).toBeLessThanOrEqual(90)
  })
  it('下端をマスの線にそろえる（家具が線の上に立つ）', () => {
    const h = 12.6
    const y = snapY(55, h)
    expect(((y + h) / CELL_H) % 1).toBeCloseTo(0)
  })
  it('上や下にはみ出さない', () => {
    expect(snapY(-10, 12)).toBe(0)
    expect(snapY(95, 12)).toBeLessThanOrEqual(88)
  })
  it('大きさはマスの倍数、最小1マス', () => {
    expect(snapSize(11, CELL_H)).toBeCloseTo(10)
    expect(snapSize(1, CELL_H)).toBeCloseTo(CELL_H)
  })
})
