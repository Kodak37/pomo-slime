import { describe, expect, it } from 'vitest'
import { calcGrowth, careMessage, carePromise, growthHint, growthStage, TALK_LINES, talkLine, petOpenUntil } from './care'

describe('careMessage', () => {
  it('ごはん: 増えた量を伝える。太ったら食べすぎと伝える', () => {
    expect(careMessage('ぷるる', { care: 'food', hunger: 25, mood: 0, weight: 0 })).toBe('ぷるるにごはんをあげた！おなか+25')
    expect(careMessage('ぷるる', { care: 'food', hunger: 5, mood: 0, weight: 10 })).toContain('食べすぎ')
  })
  it('あそぶ・トレーニング', () => {
    expect(careMessage('ぷるる', { care: 'play', hunger: -5, mood: 25, weight: 0 })).toContain('ごきげん+25')
    expect(careMessage('ぷるる', { care: 'train', hunger: -8, mood: 5, weight: -12 })).toContain('ひきしまった')
  })
})

describe('話しかけたときのひとこと（#112）', () => {
  it('どの姿にも2つ以上あり、続けて話しかけると変わる', () => {
    for (const form of Object.keys(TALK_LINES) as (keyof typeof TALK_LINES)[]) {
      expect(TALK_LINES[form].length).toBeGreaterThanOrEqual(2)
      expect(talkLine(form, 0)).not.toBe(talkLine(form, 1))
    }
  })
  it('はらぺこなら、ごはんがほしいと伝える', () => {
    expect(TALK_LINES.hungry.some(l => l.includes('ごはん'))).toBe(true)
  })
})

describe('calcGrowth（#139、care.go と同じ式）', () => {
  it.each([
    [0, 0, 0, 'nonbiri'],
    [7, 7, 0, 'nonbiri'],
    [0, 0, 21, 'muscle'],
    [14, 7, 7, 'chubby'],
    [7, 21, 0, 'bouncy'],
    [10, 10, 10, 'round'],
    [14, 0, 14, 'round'],
    [10, 10, 60, 'gorigori'],
    [50, 10, 10, 'dossiri'],
    [10, 50, 10, 'kirakira'],
    [25, 25, 25, 'king'],
  ] as const)('（25分を1回として）ごはん%i・あそぶ%i・トレーニング%i → %s', (f, p, t, want) => {
    // 点数は「分×日の重み」（#265）。表は25分を1回として書き、25倍して渡す
    expect(calcGrowth(f * 25, p * 25, t * 25)).toBe(want)
  })
  it('5分を3回では、25分を3回したのと同じには育たない（#265）', () => {
    expect(calcGrowth(0, 0, 7 * 15)).toBe('nonbiri')
    expect(calcGrowth(0, 0, 7 * 75)).toBe('muscle')
  })
  it('段階', () => {
    expect(growthStage('nonbiri')).toBe(0)
    expect(growthStage('muscle')).toBe(1)
    expect(growthStage('king')).toBe(2)
  })
})

describe('growthHint（#137・#265）', () => {
  const zero = { food: 0, play: 0, train: 0 }
  it('はじめは、選んだ世話をあと何分で1段目になるか（25分×3回＝75分）', () => {
    expect(growthHint(zero, zero, 'train', 0)).toBe('トレーニングであと75分 →「ムキムキ」')
  })
  it('選ぶ世話で、行き先が分かれる', () => {
    const week = { food: 0, play: 0, train: 21 * 25 }
    expect(growthHint(week, { food: 0, play: 0, train: 75 }, 'food', 3)).toBe('ごはんであと75分 →「まんまる」')
  })
  it('5分きざみで、残りの分を出す', () => {
    // 今日トレーニングを50分（350点）。あと25分（175点）で525点
    const week = { food: 0, play: 0, train: 350 }
    expect(growthHint(week, { food: 0, play: 0, train: 50 }, 'train', 1)).toBe('トレーニングであと25分 →「ムキムキ」')
    // 今日5分を1回（35点）。あと70分（490点）で525点
    expect(growthHint({ food: 0, play: 0, train: 35 }, { food: 0, play: 0, train: 5 }, 'train', 1)).toBe('トレーニングであと70分 →「ムキムキ」')
  })
  it('今日まだ集中しておらず、明日もどりそうなら知らせる', () => {
    // 昨日25分を2回・一昨日25分を2回のトレーニング = (6×2+5×2)×25 = 550点（ムキムキ）。明日は 550−100 = 450点で525点未満
    const week = { food: 0, play: 0, train: 22 * 25 }
    expect(growthHint(week, { food: 0, play: 0, train: 100 }, 'train', 0)).toBe('最近は集中が少なめ。このままだと明日は「のんびり」にもどるかも')
  })
  it('今日集中していれば、もどる話はしない', () => {
    const week = { food: 0, play: 0, train: 22 * 25 }
    expect(growthHint(week, { food: 0, play: 0, train: 100 }, 'train', 1)).toMatch(/^トレーニングであと/)
  })
})

describe('carePromise（#147）', () => {
  it('世話ごとに、終わったらすることを伝える', () => {
    expect(carePromise('ぷるる', 'food')).toBe('おわったら ぷるるに ごはんをあげる')
    expect(carePromise('ぷるる', 'play')).toBe('おわったら ぷるると いっしょにあそぶ')
    expect(carePromise('ぷるる', 'train')).toBe('おわったら ぷるると トレーニング')
  })
})

describe('触れ合える時間（#176）', () => {
  it('集中を終えてから10分で閉じる。まだなら0', () => {
    expect(petOpenUntil(null)).toBe(0)
    expect(petOpenUntil('こわれた日付')).toBe(0)
    expect(petOpenUntil('2026-12-26T10:00:00Z')).toBe(new Date('2026-12-26T10:10:00Z').getTime())
  })
})
