import { beforeEach, describe, expect, it } from 'vitest'
import { markSeen, mergeSeen, seenForms } from './formBook'

describe('formBook', () => {
  // vitest の node 環境には localStorage がないので、最小限の代わりを置く
  beforeEach(() => {
    const store = new Map<string, string>()
    Object.assign(globalThis, { localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } } })
  })
  it('初めて見た姿だけ true を返し、記録する', () => {
    expect(markSeen('melted')).toBe(true)
    expect(markSeen('melted')).toBe(false)
    expect(seenForms().has('melted')).toBe(true)
    expect(seenForms().has('chubby')).toBe(false)
  })
})

describe('mergeSeen（#118）', () => {
  it('アカウントの記録とこの端末の記録を合わせる', () => {
    const all = mergeSeen(['muscle', 'chubby'], new Set(['melted'] as const))
    expect([...all].sort()).toEqual(['chubby', 'melted', 'muscle'])
  })
  it('サーバーの記録がなくても端末の記録は残る', () => {
    expect([...mergeSeen(undefined, new Set(['bouncy'] as const))]).toEqual(['bouncy'])
  })
})
