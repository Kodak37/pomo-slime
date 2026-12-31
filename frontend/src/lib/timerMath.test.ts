import { describe, expect, it } from 'vitest'
import { remainingSec } from './timerMath'

describe('remainingSec', () => {
  const now = 1_000_000
  it('残り時間を秒で返す', () => {
    expect(remainingSec(now + 25 * 60 * 1000, now)).toBe(1500)
  })
  it('端数は切り上げる（0.2秒残っていたら1秒）', () => {
    expect(remainingSec(now + 200, now)).toBe(1)
  })
  it('終了時刻を過ぎていたら0（別タブで止まっていた間に終わった場合）', () => {
    expect(remainingSec(now - 5000, now)).toBe(0)
  })
})
