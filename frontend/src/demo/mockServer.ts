// デモモード専用（VITE_DEMO=1 のときだけ読み込まれる）。
// バックエンドとSupabaseなしで全画面を表示するため、/api/* を手元の仮データで返す。
// CIのスクリーンショット撮影（.github/workflows/pr-screenshots.yml）で使う。
import { unlocksFor } from '../lib/unlocks'

type Json = Record<string, unknown> | unknown[]

const now = Date.now()
const minutesAgo = (m: number) => new Date(now - m * 60_000).toISOString()

const state = {
  slime: {
    id: 'demo-user', name: 'ぷるる', hunger: 72, coins: 340,
    // ?count=30 のように指定すると、その回数集中した状態で始まる（部屋の育ち方をスクショで見るため）
    pomodoroCount: Number(new URLSearchParams(location.search).get('count') ?? 7), todayCount: 3, streak: 2, happinessBonus: 6, updatedAt: minutesAgo(3), status: 'slightly_happy',
  },
  // ?theme=forest のように指定すると、そのテーマで始まる（スクショCIでテーマごとに撮るため）
  theme: new URLSearchParams(location.search).get('theme') ?? 'warm',
  outfits: [
    { id: 1, name: 'デフォルト',   description: 'みどりのスライム',     cost: 0,   bodyColor: '#4ade80', hatType: 'none',   owned: true,  equipped: false },
    { id: 2, name: 'ブルーベリー', description: 'すずしげなあおいろ',   cost: 80,  bodyColor: '#60a5fa', hatType: 'none',   owned: true,  equipped: true },
    { id: 3, name: 'サンゴ',       description: 'あたたかなピンク',     cost: 80,  bodyColor: '#fb7185', hatType: 'none',   owned: false, equipped: false },
    { id: 4, name: 'ラベンダー',   description: 'やさしいむらさき',     cost: 80,  bodyColor: '#c084fc', hatType: 'none',   owned: false, equipped: false },
    { id: 5, name: 'おうじさま',   description: 'きんのおうかん',      cost: 150, bodyColor: '#fbbf24', hatType: 'crown',  owned: false, equipped: false },
    { id: 6, name: 'サンタ',       description: 'あかいぼうし',        cost: 150, bodyColor: '#ef4444', hatType: 'santa',  owned: false, equipped: false },
    { id: 7, name: 'うちゅうじん', description: 'ぎんいろのヘルメット', cost: 200, bodyColor: '#94a3b8', hatType: 'helmet', owned: false, equipped: false },
  ],
  furniture: [
    { id: 1, name: '木の机',         emoji: '🪵', cost: 100, happinessBonus: 2, floorOnly: false, owned: true,  equipped: true,  x: 24, y: 55, w: 16, h: 12 },
    { id: 2, name: '本棚',           emoji: '📚', cost: 120, happinessBonus: 3, floorOnly: true,  owned: false, equipped: false, x: 5,  y: 50, w: 9,  h: 16 },
    { id: 3, name: 'カーテン',       emoji: '🪟', cost: 80,  happinessBonus: 2, floorOnly: false, owned: false, equipped: false, x: 3,  y: 5,  w: 6,  h: 55 },
    { id: 4, name: 'ラグ',           emoji: '🟫', cost: 60,  happinessBonus: 1, floorOnly: true,  owned: false, equipped: false, x: 27, y: 76, w: 38, h: 5 },
    { id: 5, name: 'スタンドライト', emoji: '💡', cost: 90,  happinessBonus: 3, floorOnly: true,  owned: false, equipped: false, x: 75, y: 53, w: 5,  h: 14 },
    { id: 6, name: '観葉植物',       emoji: '🪴', cost: 70,  happinessBonus: 4, floorOnly: true,  owned: true,  equipped: true,  x: 82, y: 58, w: 7,  h: 12 },
    { id: 7, name: 'ぬいぐるみ',     emoji: '🧸', cost: 110, happinessBonus: 5, floorOnly: true,  owned: false, equipped: false, x: 52, y: 62, w: 7,  h: 8 },
  ],
  // 直近2週間ぶんの、それらしいログ
  logs: Array.from({ length: 26 }, (_, i) => ({
    id: 100 - i,
    durationMin: i % 5 === 0 ? 30 : 25,
    coinsEarned: 10 + (i % 4),
    completedAt: minutesAgo(40 + i * 11 * 60 + (i % 3) * 30),
  })),
}

function ok(body: Json, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function route(method: string, path: string, body: Record<string, unknown>): Response {
  const s = Object.assign(state.slime, { unlocks: unlocksFor(state.slime.pomodoroCount) })
  let m: RegExpMatchArray | null
  if (method === 'GET'  && path === '/api/config')  return ok({ supabaseUrl: 'https://demo.invalid', supabaseKey: 'demo' })
  if (method === 'GET'  && path === '/api/slime')   return ok(s)
  if (method === 'GET'  && path === '/api/logs')    return ok(state.logs)
  if (method === 'GET'  && path === '/api/outfits') return ok(state.outfits)
  if (method === 'GET'  && path === '/api/furniture') return ok(state.furniture)
  if (method === 'GET'  && path === '/api/room')    return ok({ theme: state.theme })
  if (method === 'PUT'  && path === '/api/room')    { state.theme = String(body.theme ?? 'warm'); return ok({ theme: state.theme }) }
  if (method === 'PUT'  && path === '/api/slime/name') { s.name = String(body.name ?? s.name); return ok(s) }
  if (method === 'POST' && path === '/api/pomodoro/start') return ok({ startedAt: new Date().toISOString(), durationMin: Number(body.durationMin ?? 25) })
  if (method === 'POST' && path === '/api/pomodoro/done') { s.coins += 10; s.pomodoroCount += 1; s.todayCount += 1; s.streak += 1; s.hunger = Math.min(100, s.hunger + 25); s.unlocks = unlocksFor(s.pomodoroCount); return ok(s) }
  if (method === 'POST' && path === '/api/feed') { s.coins = Math.max(0, s.coins - 15); s.hunger = Math.min(100, s.hunger + 30); return ok(s) }
  if (method === 'POST' && path === '/api/minigame/reward') { s.coins += 30; return ok({ awarded: 30, slime: s }) }
  if (method === 'POST' && (m = path.match(/^\/api\/outfits\/(\d+)\/(buy|equip)$/))) {
    const id = Number(m[1])
    state.outfits.forEach(o => {
      if (m![2] === 'buy' && o.id === id) o.owned = true
      if (m![2] === 'equip' && o.owned) o.equipped = o.id === id
    })
    return ok(state.outfits)
  }
  if (method === 'POST' && (m = path.match(/^\/api\/furniture\/(\d+)\/(buy|toggle)$/))) {
    const f = state.furniture.find(x => x.id === Number(m![1]))
    if (f && m[2] === 'buy') f.owned = true
    if (f && m[2] === 'toggle' && f.owned) f.equipped = !f.equipped
    return ok(state.furniture)
  }
  if (method === 'PUT' && /^\/api\/furniture\/\d+\/layout$/.test(path)) return ok({ ok: true })
  return ok({ error: 'not found in demo' }, 404)
}

export function installMockServer() {
  const realFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.origin)
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init)
    const method = (init?.method ?? 'GET').toUpperCase()
    let body: Record<string, unknown> = {}
    try { body = init?.body ? JSON.parse(String(init.body)) : {} } catch { /* 空のまま */ }
    return route(method, url.pathname, body)
  }
}
