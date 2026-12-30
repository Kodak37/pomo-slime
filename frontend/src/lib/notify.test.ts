import { beforeEach, describe, expect, it } from 'vitest'
import { notifySupport, registerNotificationWorker, resetNotificationWorkerForTest, showNotification } from './notify'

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

// Service Worker の代わり（#350）。fails: 登録に失敗する
let swShown: string[]
function setServiceWorker(opts: { fails?: boolean, showRejects?: boolean } = {}) {
  class FakeRegistration {
    showNotification(title: string) {
      if (opts.showRejects) return Promise.reject(new TypeError('No active registration'))
      swShown.push(title)
      return Promise.resolve()
    }
  }
  const reg = new FakeRegistration()
  Object.assign(globalThis, { ServiceWorkerRegistration: FakeRegistration })
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      serviceWorker: {
        register: () => opts.fails ? Promise.reject(new Error('SecurityError')) : Promise.resolve(reg),
        ready: Promise.resolve(reg),
      },
    },
  })
}

beforeEach(() => {
  store = new Map()
  created = []
  swShown = []
  resetNotificationWorkerForTest()
  Reflect.deleteProperty(globalThis, 'ServiceWorkerRegistration')
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} })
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

describe('Service Worker からの通知（#350）', () => {
  it('Android の Chrome（new Notification は作れない）でも、Service Worker があればそこから通知を出す', async () => {
    setNotification('granted', true)
    setServiceWorker()
    await registerNotificationWorker()
    expect(showNotification('ポモスライム', { body: 'x' })).toBe(true)
    await Promise.resolve()
    expect(swShown).toEqual(['ポモスライム'])
    expect(created).toEqual([])
    expect(notifySupport()).toBe('ok')
  })

  it('前に「通知が出せない」と覚えた端末でも、Service Worker が使えるならせっていで使えると出る', async () => {
    store.set('pomo-slime:notification-unusable', '1')
    setNotification('default', true)
    setServiceWorker()
    await registerNotificationWorker()
    expect(notifySupport()).toBe('ok')
  })

  it('登録を待っている間も「使える」（許可を聞ける）', () => {
    setNotification('default', true)
    setServiceWorker()
    void registerNotificationWorker()
    expect(notifySupport()).toBe('ok')
  })

  it('登録に失敗したら、これまでどおり new Notification で見分ける（例外は外に出さない）', async () => {
    setNotification('default', true)
    setServiceWorker({ fails: true })
    await expect(registerNotificationWorker()).resolves.toBeUndefined()
    expect(notifySupport()).toBe('unsupported')
  })

  it('Service Worker から出せなかったときは new Notification を試す（パソコンなら出る）', async () => {
    setNotification('granted', false)
    setServiceWorker({ showRejects: true })
    await registerNotificationWorker()
    expect(showNotification('ポモスライム', { body: 'x' })).toBe(true)
    await new Promise(r => setTimeout(r, 0))
    expect(created).toEqual(['ポモスライム'])
  })

  it('許可がないときは Service Worker があっても出さない', async () => {
    setNotification('denied', false)
    setServiceWorker()
    await registerNotificationWorker()
    expect(showNotification('ポモスライム', { body: 'x' })).toBe(false)
    expect(swShown).toEqual([])
  })

  it('Service Worker のないブラウザでは何もしない', async () => {
    setNotification('granted', false)
    await registerNotificationWorker()
    expect(showNotification('ポモスライム', { body: 'x' })).toBe(true)
    expect(created).toEqual(['ポモスライム'])
  })
})
