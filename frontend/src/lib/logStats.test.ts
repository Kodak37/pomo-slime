/// <reference types="node" />
import { afterEach, describe, expect, it } from 'vitest'
import { careCounts, countByDay, dayKey, heatLevel, heatmapWeeks, jstParts, periodStart, streakDays } from './logStats'

// 日は日本時間で区切る（#344）。テストの時刻も日本時間で書く
const pad = (n: number) => String(n).padStart(2, '0')
const jst = (y: number, m: number, d: number, h = 12, min = 0) =>
  new Date(`${y}-${pad(m)}-${pad(d)}T${pad(h)}:${pad(min)}:00+09:00`)
const at = (y: number, m: number, d: number, h = 12, min = 0) => jst(y, m, d, h, min).toISOString()

// 端末のタイムゾーンを変えても同じになるかを見るための候補。日本・夏時間のある所・日付変更線の近く
const ZONES = ['Asia/Tokyo', 'UTC', 'America/Los_Angeles', 'America/New_York', 'Europe/London', 'Pacific/Kiritimati', 'Pacific/Pago_Pago']
const originalTZ = process.env.TZ
afterEach(() => {
  if (originalTZ === undefined) delete process.env.TZ
  else process.env.TZ = originalTZ
})

describe('heatLevel', () => {
  it('0回 / 1回 / 2〜3回 / 4回以上 の4段階', () => {
    expect([0, 1, 2, 3, 4, 10].map(heatLevel)).toEqual([0, 1, 2, 2, 3, 3])
  })
})

describe('countByDay', () => {
  it('同じ日の回数をまとめる', () => {
    const m = countByDay([at(2026, 12, 24, 9), at(2026, 12, 24, 21), at(2026, 12, 23)])
    expect(m.get(dayKey(jst(2026, 12, 24)))).toBe(2)
    expect(m.get(dayKey(jst(2026, 12, 23)))).toBe(1)
  })
  it('日本時間の0時で区切る（23:59 と 0:00 は別の日）', () => {
    const m = countByDay([at(2026, 12, 23, 23, 59), at(2026, 12, 24, 0, 0)])
    expect(m.get(dayKey(jst(2026, 12, 23)))).toBe(1)
    expect(m.get(dayKey(jst(2026, 12, 24)))).toBe(1)
  })
})

describe('streakDays', () => {
  const today = jst(2026, 12, 24, 15)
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
  const today = jst(2026, 12, 24, 15) // 木曜
  const weeks = heatmapWeeks(today, 12)
  it('12列×7日', () => {
    expect(weeks).toHaveLength(12)
    weeks.forEach(w => expect(w).toHaveLength(7))
  })
  it('各列は月曜はじまり（日本時間）', () => {
    weeks.forEach(w => expect(jstParts(w[0]).day).toBe(1))
  })
  it('最後の列に今日が入る', () => {
    const last = weeks[11].map(dayKey)
    expect(last).toContain(dayKey(today))
  })
  it('日付が1日ずつ途切れずに並ぶ', () => {
    const all = weeks.flat()
    for (let i = 1; i < all.length; i++) {
      expect(all[i].getTime() - all[i - 1].getTime()).toBe(86_400_000)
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

describe('periodStart', () => {
  const day = (y: number, m: number, d: number) => jst(y, m, d, 0).getTime()
  it('「今週」は月曜の0時から（水曜に開いたとき）', () => {
    // 2026-12-30 は水曜
    expect(periodStart('week', jst(2026, 12, 30, 15)).getTime()).toBe(day(2026, 12, 28))
  })
  it('月曜に開いたら、その日の0時から', () => {
    expect(periodStart('week', jst(2026, 12, 28, 0, 5)).getTime()).toBe(day(2026, 12, 28))
  })
  it('日曜は、その週の終わり（前の月曜から）', () => {
    // 2027-01-03 は日曜。月をまたいで前の月曜（12/28）から
    expect(periodStart('week', jst(2027, 1, 3, 23, 59)).getTime()).toBe(day(2026, 12, 28))
  })
  it('「今週」の始まりは、12週間の記録マスの今週の列の最初の日と同じ', () => {
    for (let d = 1; d <= 14; d++) {
      const now = jst(2027, 1, d, 12)
      const weeks = heatmapWeeks(now, 12)
      expect(periodStart('week', now).getTime()).toBe(weeks[weeks.length - 1][0].getTime())
    }
  })
  it('「今日」はその日の0時、「今月」は1日の0時', () => {
    const now = jst(2027, 1, 1, 9)
    expect(periodStart('today', now).getTime()).toBe(day(2027, 1, 1))
    expect(periodStart('month', now).getTime()).toBe(day(2027, 1, 1))
    expect(periodStart('month', jst(2026, 12, 29, 9)).getTime()).toBe(day(2026, 12, 1))
  })
  it('「全期間」は最初から', () => {
    expect(periodStart('all').getTime()).toBe(0)
  })
})

// #344: 日本の外の端末でも、きろくの「今日」がタイマーの「今日」（サーバーの日本時間）と同じになる
describe('端末のタイムゾーンを変えても日本時間で区切る（#344）', () => {
  // Issue の例: ロサンゼルスの冬（日本の0時＝朝7時）。12/30 の朝6時台に2回、8時に1回
  // 朝6時台は日本時間 12/30 の23時台なので前の日。タイマーの「今日」は8時の1回だけ
  const now = new Date('2026-12-30T09:00:00-08:00') // 日本時間 12/31 2時
  const logs = [
    new Date('2026-12-30T06:00:00-08:00').toISOString(),
    new Date('2026-12-30T06:30:00-08:00').toISOString(),
    new Date('2026-12-30T08:00:00-08:00').toISOString(),
  ]
  const todayCount = () => {
    const since = periodStart('today', now)
    return logs.filter(t => new Date(t) >= since).length
  }
  const todayCell = () => countByDay(logs).get(dayKey(now)) ?? 0

  for (const tz of ZONES) {
    it(`${tz}: 今日の回数はタイマーと同じ1回、マスも1回`, () => {
      process.env.TZ = tz
      expect(todayCount()).toBe(1)
      expect(todayCell()).toBe(1)
      expect(countByDay(logs).get(dayKey(jst(2026, 12, 30)))).toBe(2)
    })
    it(`${tz}: 期間・マス・連続の結果が日本で見たときと同じ`, () => {
      const seen = (zone: string) => {
        process.env.TZ = zone
        const weeks = heatmapWeeks(now, 12)
        return {
          today: periodStart('today', now).getTime(),
          week: periodStart('week', now).getTime(),
          month: periodStart('month', now).getTime(),
          firstCell: weeks[0][0].getTime(),
          lastCell: weeks[11][6].getTime(),
          streak: streakDays(logs, now),
        }
      }
      const inJapan = seen('Asia/Tokyo')
      expect(seen(tz)).toEqual(inJapan)
      expect(inJapan.today).toBe(jst(2026, 12, 31, 0).getTime())
      expect(inJapan.week).toBe(jst(2026, 12, 28, 0).getTime())
      expect(inJapan.streak).toBe(2)
    })
  }

  it('タイムゾーンの切り替えがテストで効いている（端末の時刻の getHours が変わる）', () => {
    process.env.TZ = 'Asia/Tokyo'
    const h1 = now.getHours()
    process.env.TZ = 'America/Los_Angeles'
    const h2 = now.getHours()
    expect([h1, h2]).toEqual([2, 9])
  })
})
