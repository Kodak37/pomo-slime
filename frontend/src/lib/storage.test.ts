import { afterEach, describe, expect, it } from 'vitest'
import { localStore, readLocal, readSession, writeLocal, writeSession } from './storage'

// vitest の node 環境には localStorage・sessionStorage がないので、場面ごとに代わりを置く
function memory(): Storage {
  const m = new Map<string, string>()
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v) } } as Storage
}
function setArea(name: 'localStorage' | 'sessionStorage', desc: PropertyDescriptor) {
  Object.defineProperty(globalThis, name, { configurable: true, ...desc })
}

afterEach(() => {
  delete (globalThis as Record<string, unknown>).localStorage
  delete (globalThis as Record<string, unknown>).sessionStorage
})

describe('storage（#347）', () => {
  it('ふだんは書いた値が読める', () => {
    setArea('localStorage', { value: memory() })
    setArea('sessionStorage', { value: memory() })
    writeLocal('a', '1')
    writeSession('b', '2')
    expect(readLocal('a')).toBe('1')
    expect(readSession('b')).toBe('2')
    expect(readLocal('none')).toBeNull()
    localStore.setItem('c', '3')
    expect(localStore.getItem('c')).toBe('3')
  })

  it('取り出すだけで例外になるブラウザ（Cookie をブロック）でも、例外を出さない', () => {
    const blocked = { get() { throw new DOMException('The operation is insecure.', 'SecurityError') } }
    setArea('localStorage', blocked)
    setArea('sessionStorage', blocked)
    expect(() => writeLocal('a', '1')).not.toThrow()
    expect(() => writeSession('a', '1')).not.toThrow()
    expect(readLocal('a')).toBeNull()
    expect(readSession('a')).toBeNull()
  })

  it('空きがなくて書けない・読むと例外になるときも、例外を出さない', () => {
    setArea('localStorage', { value: {
      getItem: () => { throw new DOMException('denied', 'SecurityError') },
      setItem: () => { throw new DOMException('full', 'QuotaExceededError') },
    } })
    expect(() => writeLocal('a', '1')).not.toThrow()
    expect(readLocal('a')).toBeNull()
  })

  it('保存の場所そのものがない環境でも動く', () => {
    expect(readLocal('a')).toBeNull()
    expect(() => writeLocal('a', '1')).not.toThrow()
  })
})
