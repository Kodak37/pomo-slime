import { describe, expect, it } from 'vitest'
import { careCounts, countByDay, dayKey, heatLevel, heatmapWeeks, streakDays } from './logStats'

// 端末の時刻で日を区切るので、テストもローカル時刻の Date から ISO 文字列を作る
const at = (y: number, m: number, d: number, h = 12) => new Date(y, m - 1, d, h).toISOString()

describe('heatLevel', () => {
  it('0回 / 1回 / 2〜3回 / 4回以上 の4段階', () => {
    expect([0, 1, 2, 3, 4, 10].map(heatLevel)).toEqual([0, 1, 2, 2, 3, 3])
  })
})

describe('countByDay', () => {
  it('同じ日の回数をまとめる', () => {
    const m = countByDay([at(2026, 12, 24, 9), at(2026, 12, 24, 21), at(2026, 12, 23)])
    expect(m.get(dayKey(new Date(2026, 11, 24)))).toBe(2)
    expect(m.get(dayKey(new Date(2026, 11, 23)))).toBe(1)
  })
})

describe('streakDays', () => {
  const today = new Date(2026, 11, 24, 15)
  it('今日まで続いている日数を数える', () => {
    expect(streakDays([at(2026, 12, 24), at(2026, 12, 23), at(2026, 12, 22)], today)).toBe(3)
  })
  it('今日まだしていなくても、昨日まで続いていれば数える', () => {
    expect(streakDays([at(2026, 12, 23), at(2026, 12, 22)], today)).toBe(2)
  })
  it('間に空いた日があればそこで止まる', () => {
    expect(streakDays([at(2026, 12, 24), at(2026, 12, 22)], today)).toBe(1)
  })
  it('記録がなければ0', () => {
    expect(streakDays([], today)).toBe(0)
  })
})

describe('heatmapWeeks', () => {
  const today = new Date(2026, 11, 24, 15) // 木曜
  const weeks = heatmapWeeks(today, 12)
  it('12列×7日', () => {
    expect(weeks).toHaveLength(12)
    weeks.forEach(w => expect(w).toHaveLength(7))
  })
  it('各列は月曜はじまり', () => {
    weeks.forEach(w => expect(w[0].getDay()).toBe(1))
  })
  it('最後の列に今日が入る', () => {
    const last = weeks[11].map(dayKey)
    expect(last).toContain(dayKey(today))
  })
  it('日付が1日ずつ途切れずに並ぶ', () => {
    const all = weeks.flat()
    for (let i = 1; i < all.length; i++) {
      expect(Math.round((all[i].getTime() - all[i - 1].getTime()) / 86_400_000)).toBe(1)
    }
  })
})

describe('careCounts（#100）', () => {
  it('世話ごとに数え、世話のない古い記録は数えない', () => {
    expect(careCounts(['food', 'play', 'food', '', 'train', 'sleep'])).toEqual({ food: 2, play: 1, train: 1, total: 4 })
  })
  it('記録がなければ全部0', () => {
    expect(careCounts([])).toEqual({ food: 0, play: 0, train: 0, total: 0 })
  })
})
