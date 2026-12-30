/// <reference types="node" />
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { OWNER_KEY, PER_ACCOUNT_KEYS, switchOwner } from './accountSwitch'

function memory(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init))
  return {
    m,
    store: {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => { m.set(k, v) },
      removeItem: (k: string) => { m.delete(k) },
    },
  }
}

// 人ごとの値と、端末の設定・ログインそのもの
const filled = {
  'pomo-slime:timer': '{"phase":"work","durationMin":25,"endAt":1,"seconds":0}',
  'pomo-slime:seen-forms': '["nonbiri","macho"]',
  'pomo-slime:last-growth': 'macho',
  'pomo-slime:server-start': '2026-12-30T12:00:00Z',
  'pomo-slime:sound': 'off',
  'pomo-slime:daily-goal': '6',
  'pomo-slime:onboarded': '1',
  'sb-abc-auth-token': '{"access_token":"x"}',
}

describe('switchOwner（#340）', () => {
  it('別の人が入ったら、人ごとの4つを消す', () => {
    const { m, store } = memory({ ...filled, [OWNER_KEY]: 'user-a' })
    expect(switchOwner('user-b', store)).toBe(true)
    for (const k of PER_ACCOUNT_KEYS) expect(m.has(k)).toBe(false)
    expect(m.get(OWNER_KEY)).toBe('user-b')
  })

  it('別の人が入っても、音・目標・案内とログインそのものは残す', () => {
    const { m, store } = memory({ ...filled, [OWNER_KEY]: 'user-a' })
    switchOwner('user-b', store)
    expect(m.get('pomo-slime:sound')).toBe('off')
    expect(m.get('pomo-slime:daily-goal')).toBe('6')
    expect(m.get('pomo-slime:onboarded')).toBe('1')
    expect(m.get('sb-abc-auth-token')).toBe('{"access_token":"x"}')
  })

  it('同じ人が入り直したら（期限切れのあとも）何も消さない', () => {
    const { m, store } = memory({ ...filled, [OWNER_KEY]: 'user-a' })
    expect(switchOwner('user-a', store)).toBe(false)
    expect(Object.fromEntries(m)).toEqual({ ...filled, [OWNER_KEY]: 'user-a' })
  })

  it('まだ誰も覚えていない（これを入れる前から使っている）ときは、今の値を残してその人を覚える', () => {
    const { m, store } = memory(filled)
    expect(switchOwner('user-a', store)).toBe(false)
    for (const k of PER_ACCOUNT_KEYS) expect(m.get(k)).toBe(filled[k])
    expect(m.get(OWNER_KEY)).toBe('user-a')
  })

  it('A → B → A と入ると、B の値は A に残らない', () => {
    const { m, store } = memory({ [OWNER_KEY]: 'user-a' })
    switchOwner('user-b', store)
    m.set('pomo-slime:timer', 'b-timer')
    expect(switchOwner('user-a', store)).toBe(true)
    expect(m.has('pomo-slime:timer')).toBe(false)
  })

  it('id がないときは何もしない', () => {
    const { m, store } = memory({ ...filled, [OWNER_KEY]: 'user-a' })
    expect(switchOwner('', store)).toBe(false)
    expect(m.get('pomo-slime:timer')).toBe(filled['pomo-slime:timer'])
  })
})

// 新しくこの端末に値を覚えるときは、人ごとの値か端末の設定かを決めて、どちらかに入れる
const DEVICE_KEYS = [
  OWNER_KEY,
  'pomo-slime:sound',
  'pomo-slime:daily-goal',
  'pomo-slime:onboarded',
  'pomo-slime:notification-unusable',
  'pomo-slime:count-rule', // 数え方を変えたことを、この端末で知らせたか（#265）
  'pomo-slime:done-for', // 送った終了時刻の印。終了時刻ごとなので人が変わっても混ざらない（#239）
  'pomo-slime:chunk-reload-at', // sessionStorage
  'pomo-slime:done', // タブの間で知らせる BroadcastChannel の名前。覚える値ではない
]

describe('覚える値の名前（#340）', () => {
  it('アプリが覚える値は、人ごとか端末の設定かのどちらかに決まっている', () => {
    const src = join(dirname(fileURLToPath(import.meta.url)), '..')
    const found = new Set<string>()
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        const p = join(dir, name)
        if (statSync(p).isDirectory()) { if (name !== 'demo') walk(p); continue }
        if (!/\.tsx?$/.test(name) || /\.test\.tsx?$/.test(name)) continue
        for (const m of readFileSync(p, 'utf8').matchAll(/=\s*'(pomo-slime:[a-z-]+)'/g)) found.add(m[1])
      }
    }
    walk(src)
    const known = new Set<string>([...PER_ACCOUNT_KEYS, ...DEVICE_KEYS])
    expect([...found].filter(k => !known.has(k))).toEqual([])
    for (const k of PER_ACCOUNT_KEYS) expect(found).toContain(k)
  })
})
