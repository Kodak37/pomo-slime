import { describe, expect, it } from 'vitest'
import { careMessage } from './care'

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
