import { describe, expect, it } from 'vitest'
import { careMessage, TALK_LINES, talkLine } from './care'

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
