import { beforeEach, describe, expect, it } from 'vitest'
import { notifySupport, showNotification } from './notify'

// vitest の node 環境には window・localStorage・Notification がないので、最小限の代わりを置く
let store: Map<string, string>
let created: string[]
function setNotification(permission: NotificationPermission, throws: boolean) {
  class FakeNotification {
    static permission = permission
    constructor(title: string) {
      if (throws) throw new TypeError("Failed to construct 'Notification': Illegal constructor. Use ServiceWorkerRegistration.showNotification() instead.")
      created.push(title)
    }
    close() {}
  }
  Object.assign(globalThis, { Notification: FakeNotification })
}

beforeEach(() => {
  store = new Map()
  created = []
  Object.assign(globalThis, {
    localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } },
    window: globalThis,
  })
})

describe('通知（#316）', () => {
  it('パソコンの Chrome（作れる・許可済み）では通知を出す', () => {
    setNotification('granted', false)
    expect(notifySupport()).toBe('ok')
    expect(showNotification('ポモスライム', { body: 'x' })).toBe(true)
    expect(created).toEqual(['ポモスライム'])
  })

  it('許可済みでも作ると例外になる端末では、例外を外に出さずに false を返し、次からは使えないと分かる', () => {
    setNotification('granted', true)
    expect(() => showNotification('ポモスライム', { body: 'x' })).not.toThrow()
    expect(showNotification('ポモスライム', { body: 'x' })).toBe(false)
    expect(notifySupport()).toBe('unsupported')
  })

  it('許可がまだの端末では、試しに作って使えるかを見分ける（通知は出さない）', () => {
    setNotification('default', true)
    expect(notifySupport()).toBe('unsupported')
    setNotification('default', false)
    store.clear()
    expect(notifySupport()).toBe('ok')
  })

  it('許可がないときは通知を出さない', () => {
    setNotification('denied', false)
    expect(showNotification('ポモスライム', { body: 'x' })).toBe(false)
    expect(created).toEqual([])
  })

  it('Notification がないブラウザでは使えない', () => {
    Reflect.deleteProperty(globalThis, 'Notification')
    expect(notifySupport()).toBe('unsupported')
    expect(showNotification('ポモスライム', { body: 'x' })).toBe(false)
  })
})
