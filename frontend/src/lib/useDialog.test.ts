import { describe, expect, it } from 'vitest'
import { trapIndex } from './useDialog'

// 窓の中で Tab / Shift+Tab を回す番号の計算（#230）
describe('trapIndex', () => {
  it('最後の要素で Tab を押すと、最初にもどる', () => {
    expect(trapIndex(3, 2, false)).toBe(0)
  })
  it('最初の要素で Shift+Tab を押すと、最後に行く', () => {
    expect(trapIndex(3, 0, true)).toBe(2)
  })
  it('途中の要素ではブラウザにまかせる（窓の中で次へ進むだけ）', () => {
    expect(trapIndex(3, 1, false)).toBeNull()
    expect(trapIndex(3, 1, true)).toBeNull()
    expect(trapIndex(3, 0, false)).toBeNull()
    expect(trapIndex(3, 2, true)).toBeNull()
  })
  it('フォーカスが窓の外にあるときは、窓の中に引きもどす', () => {
    expect(trapIndex(3, -1, false)).toBe(0)
    expect(trapIndex(3, -1, true)).toBe(2)
  })
  it('要素が1つだけなら、Tab でも Shift+Tab でもその要素にとどまる', () => {
    expect(trapIndex(1, 0, false)).toBe(0)
    expect(trapIndex(1, 0, true)).toBe(0)
  })
  it('要素がないときはブラウザにまかせる', () => {
    expect(trapIndex(0, -1, false)).toBeNull()
  })
})
