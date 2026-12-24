// 部屋のマス目（#61）。家具はドラッグするとマスに吸いつく。
// 横16×縦20。縦を20にしたのは、壁と床の境目（部屋の高さの65%）がちょうど13マス目の線になるため。
// 家具は1つで横2〜4マス・縦2〜5マスくらいになり、細かすぎない

export const GRID_COLS = 16
export const GRID_ROWS = 20
export const CELL_W = 100 / GRID_COLS // 部屋の幅に対する%
export const CELL_H = 100 / GRID_ROWS // 部屋の高さに対する%

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v))

/** 左端をマスの線にそろえる（はみ出さないように） */
export function snapX(x: number, w: number): number {
  const snapped = Math.round(x / CELL_W) * CELL_W
  return clamp(snapped, 0, Math.max(0, 100 - w))
}

/** 下端（家具が立つ位置）をマスの線にそろえ、そのときの上端を返す */
export function snapY(y: number, h: number): number {
  const bottom = Math.round((y + h) / CELL_H) * CELL_H
  return clamp(bottom - h, 0, Math.max(0, 100 - h))
}

/** 大きさを変えられる家具（窓）の幅・高さをマスの倍数にする（最小1マス） */
export function snapSize(size: number, cell: number): number {
  return Math.max(cell, Math.round(size / cell) * cell)
}
