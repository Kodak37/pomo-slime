import { describe, expect, it } from 'vitest'
import { coinMultiplier, remainingSec, streakBonus } from './timerMath'

describe('coinMultiplier', () => {
  it('25分がいちばん高い（100%）', () => {
    expect(coinMultiplier(25)).toBe(1)
  })
  it('1分ずれるごとに4%下がる（短くても長くても同じ）', () => {
    expect(coinMultiplier(20)).toBeCloseTo(0.8)
    expect(coinMultiplier(30)).toBeCloseTo(0.8)
  })
  it('20%より下がらない', () => {
    expect(coinMultiplier(5)).toBeCloseTo(0.2)
    expect(coinMultiplier(60)).toBeCloseTo(0.2)
  })
})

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

describe('streakBonus', () => {
  it('1回目はボーナスなし、2回目から+2ずつ', () => {
    expect(streakBonus(1)).toBe(0)
    expect(streakBonus(2)).toBe(2)
    expect(streakBonus(4)).toBe(6)
  })
  it('最大+10で止まる', () => {
    expect(streakBonus(6)).toBe(10)
    expect(streakBonus(20)).toBe(10)
  })
  it('0回や負の値ではボーナスなし', () => {
    expect(streakBonus(0)).toBe(0)
  })
})
