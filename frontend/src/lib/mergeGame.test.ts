import { describe, expect, it } from 'vitest'
import { MAX_LEVEL, SIZE, group, hasMove, newBoard, seededRng, tap, type Board } from './mergeGame'

const fixed = (v: number) => () => v // いつも同じ値を返す乱数（補充は 0.1 → レベル1）

describe('スライムあわせ', () => {
  const b: Board = [
    [1, 1, 2, 3, 3],
    [1, 2, 2, 3, 1],
    [2, 3, 1, 2, 2],
    [3, 1, 2, 1, 3],
    [1, 2, 3, 2, 1],
  ]

  it('同じレベルでとなり合う群れを見つける', () => {
    expect(group(b, 0, 0)).toHaveLength(3) // 左上の1が3匹
    expect(group(b, 0, 2)).toHaveLength(3) // 2が3匹
    expect(group(b, 4, 0)).toHaveLength(1)
  })

  it('1匹だけのところは合体できない', () => {
    expect(tap(b, 4, 0, fixed(0.1))).toBeNull()
  })

  it('合体するとタップした所のレベルが1上がり、点が入る', () => {
    const res = tap(b, 1, 0, fixed(0.1))!
    expect(res.gained).toBe(2 * 3) // 新しいレベル2 × 3匹
    // (1,0) は下に詰められても、その列の下の方にレベル2がいる
    expect(res.board.flat().filter(v => v === 0)).toHaveLength(0) // 空きは補充される
  })

  it('空いたところは上から詰まり、盤面の大きさは変わらない', () => {
    const res = tap(b, 0, 3, fixed(0.1))!
    expect(res.board).toHaveLength(SIZE)
    res.board.forEach(row => expect(row).toHaveLength(SIZE))
  })

  it('最大レベルどうしを合体すると消えてボーナス', () => {
    const top: Board = [
      [MAX_LEVEL, MAX_LEVEL, 1, 2, 1],
      [2, 1, 2, 1, 2],
      [1, 2, 1, 2, 1],
      [2, 1, 2, 1, 2],
      [1, 2, 1, 2, 1],
    ]
    const res = tap(top, 0, 0, fixed(0.1))!
    expect(res.gained).toBe((MAX_LEVEL + 1) * 2 * 2)
    expect(res.board.flat()).not.toContain(MAX_LEVEL + 1)
  })

  it('最初の盤面には、必ずまとめられる所がある', () => {
    for (let seed = 1; seed < 30; seed++) expect(hasMove(newBoard(seededRng(seed)))).toBe(true)
  })
})
