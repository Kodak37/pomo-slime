import { describe, expect, it } from 'vitest'
import { SOUNDS } from './se'

describe('SOUNDS', () => {
  it('どの音も1秒以内に終わる（操作の邪魔をしない長さ）', () => {
    for (const [name, s] of Object.entries(SOUNDS)) {
      const end = Math.max(...s.notes.map(n => n.at + n.len), ...(s.noise ?? []).map(n => n.at + n.len))
      expect(end, name).toBeLessThanOrEqual(1)
    }
  })
  it('音量は小さめ（0.15以下）', () => {
    for (const s of Object.values(SOUNDS)) for (const n of s.notes) expect(n.vol ?? 0.05).toBeLessThanOrEqual(0.15)
  })
})
