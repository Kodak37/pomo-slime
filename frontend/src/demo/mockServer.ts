// デモモード専用（VITE_DEMO=1 のときだけ読み込まれる）。
// バックエンドとSupabaseなしで全画面を表示するため、/api/* を手元の仮データで返す。
// CIのスクリーンショット撮影（.github/workflows/pr-screenshots.yml）で使う。
import { unlocksFor } from '../lib/unlocks'
import { calcGrowth, FOCUS_UNIT_MIN as U } from '../lib/care'
import { GUESTS } from '../art/guests'
import { writeLocal } from '../lib/storage'

type Json = Record<string, unknown> | unknown[]

const now = Date.now()
const minutesAgo = (m: number) => new Date(now - m * 60_000).toISOString()

const state = {
  slime: {
    id: 'demo-user', name: 'ぷるる', hunger: 72, coins: 340,
    // ?count=30 のように指定すると、その回数集中した状態で始まる（部屋の育ち方をスクショで見るため）
    pomodoroCount: Number(new URLSearchParams(location.search).get('count') ?? 7), todayCount: Number(new URLSearchParams(location.search).get('today') ?? 2), streak: 2,
    // 集中の量は分で数える（#265）。仮データは1回25分として始める
    focusMin: Number(new URLSearchParams(location.search).get('count') ?? 7) * U, todayMin: Number(new URLSearchParams(location.search).get('today') ?? 2) * U, happinessBonus: 6, updatedAt: minutesAgo(3), status: 'slightly_happy',
    mood: 64, weight: 50, form: 'round', care: { food: 4, play: 2, train: 1 }, lastCare: 'food',
    // 育ち（#139）: 直近7日間の世話の点数（1分あたり 今日=7点…6日前=1点）と、重みなしの分、そこから決まる姿
    week: { food: 12 * U, play: 10 * U, train: 9 * U }, weekMin: { food: 2 * U, play: 2 * U, train: 2 * U }, growth: 'round',
    // ?pet=1 で休憩中（触れ合える）状態から始まる
    petsLeft: new URLSearchParams(location.search).get('pet') ? 3 : 0,
    // ?away=3 で、3日ぶりに開いた状態から始まる（おかえり、#106）
    // ?pet=1 のときは2分前に終えたことにする（触れ合える10分の中、#176）
    // ふつうは20分前に終えたことにする（連続2回がまだ続いている30分の中、#334）
    lastDoneAt: minutesAgo(new URLSearchParams(location.search).get('pet') ? 2 : Number(new URLSearchParams(location.search).get('away') ?? 0) * 24 * 60 + 20) as string | null,
    // ずかん（#118）: アカウントに残っている、これまでに見た姿
    seenForms: ['nonbiri', 'round', 'hungry'] as string[],
    // おきゃくさん（#136）: 今日3回集中すると来る。?today=3 で来ている状態から始まる
    guest: '' as string,
    seenGuests: ['turtle', 'ghost'] as string[],
    // 進行中の集中（#242）。?other=10 で、ほかの端末が10分前に25分の集中を始めた状態から始まる
    pomodoroStartedAt: (new URLSearchParams(location.search).get('other') ? minutesAgo(Number(new URLSearchParams(location.search).get('other'))) : null) as string | null,
    pomodoroPlannedMin: (new URLSearchParams(location.search).get('other') ? 25 : null) as number | null,
    result: undefined as undefined | { care: string; hunger: number; mood: number; weight: number },
  },
  // 届いた声（#154）。デモの仮データ
  feedback: [
    { id: 3, name: 'もちもち', kind: 'bug', message: 'ずかんを開いたら画面が茶色になって動かなくなった', userAgent: 'demo', done: false, createdAt: minutesAgo(30) },
    { id: 2, name: 'ぷにお', kind: 'idea', message: '帽子をもっと増やしてほしい！ねこみみかわいい', userAgent: 'demo', done: false, createdAt: minutesAgo(180) },
    { id: 1, name: 'ぷるる', kind: 'other', message: '毎日つかってます', userAgent: 'demo', done: true, createdAt: minutesAgo(1500) },
  ] as { id: number; name: string; kind: string; message: string; userAgent: string; done: boolean; createdAt: string }[],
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
    { id: 8, name: 'リボン',       description: 'ももいろのリボン',     cost: 0,   bodyColor: '#f9a8d4', hatType: 'ribbon',  owned: false, equipped: false },
    { id: 9, name: 'ふたば',       description: 'わかばいろのふたば',   cost: 0,   bodyColor: '#a3e635', hatType: 'leaf',    owned: false, equipped: false },
    { id: 10, name: 'ねこみみ',    description: 'オレンジのねこみみ',   cost: 0,   bodyColor: '#fb923c', hatType: 'catears', owned: false, equipped: false },
  ],
  // 直近2週間ぶんの、それらしいログ
  logs: Array.from({ length: 26 }, (_, i) => ({
    id: 100 - i,
    durationMin: i % 5 === 0 ? 30 : 25,
    coinsEarned: 10 + (i % 4),
    completedAt: minutesAgo(40 + i * 11 * 60 + (i % 3) * 30),
    // 古い記録（世話を選ぶ前）も混ぜる
    care: i >= 22 ? '' : (['food', 'food', 'play', 'train', 'food', 'play'] as const)[i % 6],
  })),
}

// きろくの合計（#253）。本物のサーバーと同じく、一覧（新しい1000件まで）とは別に全部を数える。
// ?older=1200 のように指定すると、一覧に入らない古い記録（25分・世話なし）がそれだけあることにする
const olderLogs = Number(new URLSearchParams(location.search).get('older') ?? 0)
function logSummary() {
  const care = { food: 0, play: 0, train: 0 }
  for (const l of state.logs) if (l.care === 'food' || l.care === 'play' || l.care === 'train') care[l.care]++
  return {
    count: state.logs.length + olderLogs,
    minutes: state.logs.reduce((s, l) => s + l.durationMin, 0) + olderLogs * 25,
    care,
  }
}

// ?form=melted のように指定すると、その姿で始まる（姿ごとの絵をスクショで見るため）
// 様子（とけた・はらぺこ・しょんぼり）は、おなか・ごきげんで決まる
const CONDITION_STATE: Record<string, [number, number]> = { melted: [8, 50], hungry: [25, 50], sulky: [60, 15] }
// 育ちの姿（#139）は、直近7日間の世話の点数で決まる
const GROWTH_WEEK: Record<string, [number, number, number]> = {
  nonbiri: [5, 4, 3], muscle: [5, 4, 20], chubby: [20, 5, 4], bouncy: [5, 20, 4], round: [12, 10, 9],
  gorigori: [10, 10, 60], dossiri: [60, 10, 10], kirakira: [10, 60, 10], king: [25, 25, 25],
}
function setForm(form: string) {
  if (CONDITION_STATE[form]) {
    const [h, m] = CONDITION_STATE[form]
    Object.assign(state.slime, { hunger: h, mood: m, form })
  }
  if (GROWTH_WEEK[form]) {
    const [food, play, train] = GROWTH_WEEK[form]
    const n = (v: number) => Math.round(v / 5) * U
    // 育ちの姿にするときは、おなか・ごきげんも元気な値にもどす（でないと、はらぺこのまま見えない）
    if (state.slime.hunger < 35 || state.slime.mood < 30) Object.assign(state.slime, { hunger: 72, mood: 64 })
    Object.assign(state.slime, { week: { food: food * U, play: play * U, train: train * U }, weekMin: { food: n(food), play: n(play), train: n(train) }, growth: form, form })
  }
}
const formParam = new URLSearchParams(location.search).get('form')
if (formParam) setForm(formParam)
// ?decline=1 で、今日まだ集中しておらず、明日は手前の姿にもどりそうな状態にする（#137）
if (new URLSearchParams(location.search).get('decline')) {
  Object.assign(state.slime, { week: { food: 0, play: 0, train: 22 * U }, weekMin: { food: 0, play: 0, train: 4 * U }, growth: 'muscle', form: 'muscle', todayCount: 0, todayMin: 0, lastCare: 'train' })
}
// ?seen=all でずかんを全部見た状態にする
if (new URLSearchParams(location.search).get('seen') === 'all') {
  writeLocal('pomo-slime:seen-forms', JSON.stringify([...Object.keys(CONDITION_STATE), ...Object.keys(GROWTH_WEEK)]))
}

// ?outfit=5 のように指定すると、その着せ替えを着た状態で始まる（帽子の見え方をスクショで見るため）
const outfitParam = Number(new URLSearchParams(location.search).get('outfit') ?? 0)
if (outfitParam) state.outfits.forEach(o => { o.equipped = o.id === outfitParam })
// 見た目（#121）。?outfit= の着せ替えから決める（その色のからだ、帽子があればあたまに）
const eq = state.outfits.find(o => o.equipped) ?? state.outfits[0]
const lookState = { body: eq.id, star: 0, hat: eq.hatType !== 'none' ? eq.id : 0 }
// ?look=2-6-5 で「からだ-ほし-あたま」を直接決める（部位を組み合わせた見た目をスクショで見るため）
const lookParam = new URLSearchParams(location.search).get('look')?.split('-').map(Number)
if (lookParam?.length === 3) Object.assign(lookState, { body: lookParam[0], star: lookParam[1], hat: lookParam[2] })
const lookOut = () => {
  const by = (id: number) => state.outfits.find(o => o.id === id)
  return { ...lookState, bodyColor: by(lookState.body)?.bodyColor ?? '#4ade80', starColor: lookState.star ? by(lookState.star)?.bodyColor ?? '' : '', hatType: lookState.hat ? by(lookState.hat)?.hatType ?? 'none' : 'none' }
}

// サーバー（backend/model/care.go）と同じ世話の効き方と、姿の決まり方
const clamp = (v: number) => Math.max(0, Math.min(100, v))
let pendingCare = 'food'
let pendingDuration = 25
function applyCare(care: string, h: number, m: number, w: number, a = 25): [number, number, number] {
  if (care === 'food') { const n = h + a; if (n > 100) w += Math.floor((n - 100) / 2); h = n }
  if (care === 'play') { m += a; h -= Math.floor(a / 5) }
  if (care === 'train') { w -= Math.floor(a / 2); h -= Math.floor(a / 3); m += Math.floor(a / 5) }
  return [clamp(h), clamp(m), clamp(w)]
}
// 今日合わせて75分集中したら、おきゃくさん（デモではいつも「ねこ」）が来る（#265）
function visitGuest() {
  const s = state.slime
  if (s.todayMin >= 3 * U) { s.guest = 'cat'; if (!s.seenGuests.includes('cat')) s.seenGuests.push('cat') }
}

function calcForm(h: number, m: number, growth: string) {
  return h < 15 ? 'melted' : h < 35 ? 'hungry' : m < 30 ? 'sulky' : growth
}

function ok(body: Json, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

// おなか・ごきげんは、サーバーと同じく 28.8分で1ずつ減る（backend/model/slime.go・care.go、lib/hunger.ts）。
// 以前の仮データは減らなかったので、ためし用ページ（/try）で「+1日」しても、はらぺこにならなかった（#196）
const DECAY_MS = 28.8 * 60_000
function decay() {
  const s = state.slime
  const since = new Date(s.updatedAt).getTime()
  const steps = Math.floor((Date.now() - since) / DECAY_MS)
  if (steps <= 0) return
  s.hunger = clamp(s.hunger - steps)
  s.mood = clamp(s.mood - steps)
  s.updatedAt = new Date(since + steps * DECAY_MS).toISOString()
  s.form = calcForm(s.hunger, s.mood, s.growth)
}
/** 世話やパネルで値を変えたら、減り始めをそこからにする */
const touch = () => { state.slime.updatedAt = new Date().toISOString() }

const failParam = new URLSearchParams(location.search).get('fail')
let doneLost = false
// ?fail=config・?fail=slime（#213）: 開いたときの読み込みを、自動の送り直し（1回目＋4回）が全部失敗するまで落とす。
// そのあと「もう一度」を押すと通る
const LOAD_FAILS = 5
let loadFailed = 0
const failLoad = (what: string) => failParam === what && loadFailed++ < LOAD_FAILS

const STARTED_KEY = 'pomo-slime:demo-started'
// 保存できないブラウザ（#347）でも仮サーバーが動くように、保存できないときはこのタブの中だけで覚える
let startedMem: string | null = null
function getStarted(): string | null {
  try { return localStorage.getItem(STARTED_KEY) } catch { return startedMem }
}
function setStarted(v: string | null) {
  try {
    if (v === null) localStorage.removeItem(STARTED_KEY)
    else localStorage.setItem(STARTED_KEY, v)
  } catch { startedMem = v }
}
/** 進行中の回を、このブラウザではなく「ほかの端末」が始めたか（#242）。本物のサーバーと同じく、早すぎる終わりを断る */
let startedElsewhere = !!new URLSearchParams(location.search).get('other')
/**
 * この回の「終わった」をまだ誰も数えていなければ true。始めた印（その回の番号）は localStorage でタブの間で共有し、
 * 数えたかどうかは navigator.locks（ブラウザがタブの間で1つだけ渡す印）で決める。
 * localStorage だけだと、ほぼ同時に送った2つのタブが両方とも「まだ」と読んでしまうことがあるため
 */
async function takeStarted(): Promise<boolean> {
  const id = getStarted()
  if (!id) return false
  if (!navigator.locks) { setStarted(null); return true }
  return new Promise(resolve => {
    // 数えたタブは、開いている間ずっと印を持つ（同じ回をもう一度数えない）
    navigator.locks.request(`pomo-slime:demo-done:${id}`, { ifAvailable: true }, lock => {
      resolve(lock !== null)
      if (lock) return new Promise(() => {})
    })
  })
}

// 連続は、前に終えてから30分より空けて始めると途切れる（サーバーの streakGap・nextStreak と同じ、backend/model/slime.go、#334）
const STREAK_GAP_MS = 30 * 60_000
function nextStreak(prev: number, lastDoneAt: string | null, startedAt: string | null): number {
  if (!lastDoneAt || !startedAt || Date.parse(startedAt) - Date.parse(lastDoneAt) > STREAK_GAP_MS) return 1
  return prev + 1
}
// 画面に出す連続（サーバーの GetSlime と同じ）。終えて30分以内か、進行中の回がその30分以内に始まっていれば前の数、ほかは0
function shownStreak(s: { streak: number; lastDoneAt: string | null; pomodoroStartedAt: string | null }): number {
  if (!s.lastDoneAt) return 0
  const last = Date.parse(s.lastDoneAt)
  if (Date.now() - last <= STREAK_GAP_MS) return s.streak
  if (s.pomodoroStartedAt && Date.parse(s.pomodoroStartedAt) - last <= STREAK_GAP_MS) return s.streak
  return 0
}

// 返すスライム（サーバーの GetSlime と同じ）。次の集中を始めていたら触れ合えない（#328）
function slimeOut(s: typeof state.slime) {
  return { ...s, streak: shownStreak(s), petsLeft: s.pomodoroStartedAt ? 0 : s.petsLeft }
}

function route(method: string, path: string, body: Record<string, unknown>): Response {
  decay()
  const s = Object.assign(state.slime, { unlocks: unlocksFor(Math.floor(state.slime.focusMin / U)) })
  let m: RegExpMatchArray | null
  if (method === 'GET'  && path === '/api/config'  && failLoad('config')) return ok({ error: 'internal' }, 503)
  if (method === 'GET'  && path === '/api/slime'   && failLoad('slime'))  return ok({ error: 'internal' }, 503)
  if (method === 'GET'  && path === '/api/config')  return ok({ supabaseUrl: 'https://demo.invalid', supabaseKey: 'demo' })
  if (method === 'GET'  && path === '/api/slime')   { if (!s.seenForms.includes(s.form)) s.seenForms.push(s.form); visitGuest(); return ok(slimeOut(s)) }
  if (method === 'GET'  && path === '/api/logs')    return ok(state.logs)
  if (method === 'GET'  && path === '/api/logs/summary') return ok(logSummary())
  if (method === 'GET'  && path === '/api/outfits') return ok(state.outfits)
  if (method === 'GET'  && path === '/api/look')    return ok(lookOut())
  if (method === 'PUT'  && path === '/api/look') {
    const b = { body: Number(body.body), star: Number(body.star ?? 0), hat: Number(body.hat ?? 0) }
    const usable = (id: number) => id === 0 || state.outfits.some(o => o.id === id && (o.owned || s.unlocks.outfits.includes(id)))
    if (!usable(b.body) || !usable(b.star) || !usable(b.hat)) return ok({ error: 'not_owned' }, 409)
    Object.assign(lookState, { body: b.body, star: b.star, hat: b.hat })
    return ok(lookOut())
  }
  // ひとこと送る（#154）。?admin=1 で管理者として、届いた声の一覧も見られる
  if (method === 'POST' && path === '/api/feedback') {
    const msg = String(body.message ?? '').trim()
    if (!msg || [...msg].length > 1000) return ok({ error: 'invalid_input' }, 400)
    state.feedback.unshift({ id: state.feedback.length + 1, name: s.name, kind: String(body.kind ?? 'other'), message: msg, userAgent: 'demo', done: false, createdAt: new Date().toISOString() })
    return ok({ ok: true })
  }
  if (method === 'GET' && path === '/api/admin/feedback') {
    if (!new URLSearchParams(location.search).get('admin')) return ok({ error: 'forbidden' }, 403)
    return ok(state.feedback)
  }
  if (method === 'POST' && (m = path.match(/^\/api\/admin\/feedback\/(\d+)\/done$/))) {
    const f = state.feedback.find(x => x.id === Number(m![1]))
    if (f) f.done = Boolean(body.done)
    return ok({ ok: true })
  }
  if (method === 'GET'  && path === '/api/room')    return ok({ theme: state.theme })
  if (method === 'PUT'  && path === '/api/room')    { state.theme = String(body.theme ?? 'warm'); return ok({ theme: state.theme }) }
  if (method === 'PUT'  && path === '/api/slime/name') { s.name = String(body.name ?? s.name); return ok(slimeOut(s)) }
  // 数えられなかったときの状態コードは本物（backend/handler/errors.go）と同じ 409 にそろえる（#339）
  // 送信の失敗を試す（#205）。?fail=start: 始めがずっと失敗 / ?fail=done: 終わりがずっと失敗 /
  // ?fail=done-lost: 終わりの1回目はサーバーで数えたのに返事が届かない（送り直すと「開始記録がない」）
  if (method === 'POST' && path === '/api/pomodoro/start' && failParam === 'start') return ok({ error: 'internal' }, 503)
  if (method === 'POST' && path === '/api/pomodoro/done' && failParam === 'done') return ok({ error: 'internal' }, 503)
  if (method === 'POST' && path === '/api/pomodoro/done' && failParam === 'done-lost' && doneLost) return ok({ error: 'pomodoro_not_started' }, 409)
  if (method === 'POST' && path === '/api/pomodoro/start') {
    setStarted(String(performance.timeOrigin + performance.now()))
    pendingCare = String(body.care ?? 'food'); pendingDuration = Number(body.durationMin ?? 25)
    startedElsewhere = false
    Object.assign(s, { pomodoroStartedAt: new Date().toISOString(), pomodoroPlannedMin: pendingDuration })
    return ok({ startedAt: s.pomodoroStartedAt, durationMin: pendingDuration })
  }
  // 途中でやめた回の開始を消す（#328）。本物と同じく、送られた開始時刻が今の回と同じときだけ
  if (method === 'POST' && path === '/api/pomodoro/cancel') {
    const at = Date.parse(String(body.startedAt ?? ''))
    if (!Number.isFinite(at)) return ok({ error: 'invalid_input' }, 400)
    if (s.pomodoroStartedAt && Date.parse(s.pomodoroStartedAt) === at) {
      setStarted(null)
      Object.assign(s, { pomodoroStartedAt: null, pomodoroPlannedMin: null })
    }
    return ok(slimeOut(s))
  }
  // ほかの端末で始めなおされたあとに、こちらの回が終わった（#242）。本物のサーバーは開始からの時間で断る
  if (method === 'POST' && path === '/api/pomodoro/done' && startedElsewhere && s.pomodoroStartedAt && s.pomodoroPlannedMin
    && Date.now() - Date.parse(s.pomodoroStartedAt) < s.pomodoroPlannedMin * 60_000 - 30_000) return ok({ error: 'pomodoro_too_early' }, 409)
  if (method === 'POST' && path === '/api/pomodoro/done') { s.coins += 10; startedElsewhere = false; s.streak = nextStreak(s.streak, s.lastDoneAt, s.pomodoroStartedAt); Object.assign(s, { pomodoroStartedAt: null, pomodoroPlannedMin: null }); s.pomodoroCount += 1; s.todayCount += 1; 
    const [h, mo, w] = applyCare(pendingCare, s.hunger, s.mood, s.weight, pendingDuration)
    s.result = { care: pendingCare, hunger: h - s.hunger, mood: mo - s.mood, weight: w - s.weight }
    // 集中した分だけ数える（#265）。サーバーと同じく60分で頭打ち
    const min = Math.min(pendingDuration, 60)
    s.week[pendingCare as 'food'] += 7 * min
    s.weekMin[pendingCare as 'food'] += min
    s.todayMin += min; s.focusMin += min
    s.growth = calcGrowth(s.week.food, s.week.play, s.week.train)
    Object.assign(s, { hunger: h, mood: mo, weight: w, form: calcForm(h, mo, s.growth), lastCare: pendingCare, petsLeft: 3, lastDoneAt: new Date().toISOString() })
    touch()
    s.care[pendingCare as 'food'] += 1
    s.unlocks = unlocksFor(Math.floor(s.focusMin / U)); visitGuest()
    // 本物のサーバーと同じく、きろく（/api/logs）にも今回分を足す（#207）。
    // 時刻は new Date()（ためし用ページでは早送りした時計）で作り、きろくの「今日」の判定とそろえる
    state.logs.unshift({ id: Math.max(0, ...state.logs.map(l => l.id)) + 1, durationMin: pendingDuration, coinsEarned: 10, completedAt: new Date().toISOString(), care: pendingCare as typeof state.logs[number]['care'] })
    if (failParam === 'done-lost' && !doneLost) { doneLost = true; return ok({ error: 'internal' }, 503) }
    return ok(slimeOut(s)) }
  if (method === 'POST' && path === '/api/pet') {
    if (s.petsLeft <= 0 || s.pomodoroStartedAt) return ok({ error: 'pet_not_now' }, 409)
    s.petsLeft -= 1; s.mood = clamp(s.mood + 3); s.form = calcForm(s.hunger, s.mood, s.growth); touch(); return ok(slimeOut(s))
  }
  if (method === 'POST' && (m = path.match(/^\/api\/outfits\/(\d+)\/equip$/))) {
    const id = Number(m[1])
    // 以前買ったものか、集中した回数で解放されたものだけ着られる（サーバーと同じ）
    if (!state.outfits.some(o => o.id === id && (o.owned || s.unlocks.outfits.includes(id)))) return ok({ error: 'not_owned' }, 409)
    state.outfits.forEach(o => { o.equipped = o.id === id })
    return ok(state.outfits)
  }
  return ok({ error: 'not found in demo' }, 404)
}

// ためし用ページ（/try、#184）のパネルから、仮データを好きな状態に変える
export const tryControls = {
  forms: [...Object.keys(GROWTH_WEEK), ...Object.keys(CONDITION_STATE)],
  get: () => { decay(); return state.slime },
  setForm(form: string) { decay(); setForm(form); touch() },
  setHunger(v: number) { decay(); const s = state.slime; s.hunger = clamp(v); s.form = calcForm(s.hunger, s.mood, s.growth); touch() },
  setMood(v: number) { decay(); const s = state.slime; s.mood = clamp(v); s.form = calcForm(s.hunger, s.mood, s.growth); touch() },
  setToday(n: number) {
    const s = state.slime
    s.todayCount = Math.max(0, n)
    s.todayMin = s.todayCount * U
    if (s.todayMin < 3 * U) s.guest = ''
    visitGuest()
  },
  /** ほかの端末（スマホなど）で、今から25分の集中を始めたことにする（#242） */
  startElsewhere() {
    startedElsewhere = true
    Object.assign(state.slime, { pomodoroStartedAt: new Date().toISOString(), pomodoroPlannedMin: 25 })
  },
  /** 集中を終えたばかり（休憩中に触れ合える）状態にする */
  openPet() { Object.assign(state.slime, { petsLeft: 3, lastDoneAt: new Date().toISOString() }) },
  /** 次の日になったことにする（今日の回数とおきゃくさんを0から） */
  /**
   * 次の日になったことにする（今日の回数とおきゃくさんを0から）。
   * 育ちの点数は「今日の1分=7点、1日前=6点…」なので、1日たつと1分につき1点ずつ減る（#199）。
   * 仮データは日ごとの記録を持っていないので、分の数だけ減らす近い計算にしている（7日たてばほぼ0）
   */
  nextDay() {
    const s = state.slime
    for (const c of ['food', 'play', 'train'] as const) {
      s.week[c] = Math.max(0, s.week[c] - s.weekMin[c])
      if (s.week[c] === 0) s.weekMin[c] = 0
    }
    s.growth = calcGrowth(s.week.food, s.week.play, s.week.train)
    Object.assign(s, { todayCount: 0, todayMin: 0, guest: '', form: calcForm(s.hunger, s.mood, s.growth) })
  },
  seeAllForms() {
    state.slime.seenForms = [...Object.keys(CONDITION_STATE), ...Object.keys(GROWTH_WEEK)]
    state.slime.seenGuests = GUESTS.map(g => g.id)
  },
}

export function installMockServer() {
  const realFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.origin)
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) return realFetch(input, init)
    const method = (init?.method ?? 'GET').toUpperCase()
    let body: Record<string, unknown> = {}
    try { body = init?.body ? JSON.parse(String(init.body)) : {} } catch { /* 空のまま */ }
    // ログインの合言葉が切れていたとき（#256）。?fail=done-401: はじめのトークン（demo-token）で送った終わりだけを断る。
    // 取り直したトークン（demo-token-1 など）なら通る / ?fail=done-401-always: 本当にログインが切れていて、ずっと断る
    if (method === 'POST' && url.pathname === '/api/pomodoro/done') {
      const auth = new Headers(init?.headers).get('Authorization')
      if (failParam === 'done-401-always' || (failParam === 'done-401' && auth === 'Bearer demo-token')) return ok({ error: 'unauthorized' }, 401)
    }
    // 本物のサーバーと同じく「始めた」がないと数えず、同じ回を2回は数えない。同じブラウザのタブで共有する。
    // 2つのタブで開いて両方が「終わった」を送ると、2つ目は断られる（#239 を e2e で確かめるため）
    if (method === 'POST' && url.pathname === '/api/pomodoro/done' && !failParam && !(await takeStarted())) return ok({ error: 'pomodoro_not_started' }, 409)
    return route(method, url.pathname, body)
  }
}
