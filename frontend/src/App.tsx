import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react'
import type { Session } from '@supabase/auth-js'
import { PomodoroTimer } from './components/PomodoroTimer'
import { THEMES } from './components/RoomSettings'
import { AuthPage } from './components/AuthPage'
import type { WardrobeTab } from './components/Wardrobe'
import { markSeen } from './lib/formBook'
import { FORM_BOOK } from './art/slimeArt'
import { Onboarding } from './components/Onboarding'
import { hasSeenOnboarding, markOnboardingSeen } from './lib/onboarding'
import { initSupabase, getSupabase } from './lib/supabase'
import { LoadScreen } from './components/LoadScreen'
import { apiJson, setAuthToken, notifyError, onNotify, withRetry, ApiError, START_RETRY, DONE_RETRY, LOAD_RETRY } from './lib/api'
import type { Look } from './lib/look'
import { claimDone, announceDone, waitForDone, listenForDone } from './lib/tabSync'
import { rememberStart, lastStart, runningElsewhere, restartedElsewhere, ownStartToCancel } from './lib/otherDevice'
import { switchOwner } from './lib/accountSwitch'
import './index.css'
import { Icon } from './art/Icon'
import type { IconName } from './art/icons'
import { UNLOCK_RULES, type Unlocks } from './lib/unlocks'
import { guestById } from './art/guests'
import { startVisiblePolling } from './lib/visiblePoll'
import { CARES, FOCUS_UNIT_MIN, careMessage, carePromise, growthHint, growthStage, petOpenUntil, talkLine, type Care, type CareResult, type Form, type Growth } from './lib/care'
import { playSE } from './lib/se'
import { reloadOnFail } from './lib/reloadOnFail'
import { readLocal, writeLocal } from './lib/storage'

// 作業タブ以外の画面は、開いたときに読み込む（最初に読むJSを小さくして、起動を速くするため）。
// named export なので default に付け替えて React.lazy に渡す
const SlimeRoom   = lazy(reloadOnFail(() => import('./components/SlimeRoom').then(m => ({ default: m.SlimeRoom }))))
const PomodoroLog = lazy(reloadOnFail(() => import('./components/PomodoroLog').then(m => ({ default: m.PomodoroLog }))))
const Wardrobe    = lazy(reloadOnFail(() => import('./components/Wardrobe').then(m => ({ default: m.Wardrobe }))))
const SlimeBook   = lazy(reloadOnFail(() => import('./components/SlimeBook').then(m => ({ default: m.SlimeBook }))))
const Settings    = lazy(reloadOnFail(() => import('./components/Settings').then(m => ({ default: m.Settings }))))

function Loading() {
  return <div className="lazy-loading">よみこみ中…</div>
}

// 2026-12-24 の見直しで、作業タブとスライムタブを「ホーム」にまとめた（開いたらスライムがいて、そのまま始められるように）
type Tab = 'home' | 'log' | 'settings'

interface SlimeData {
  id: string; name: string; hunger: number; coins: number
  pomodoroCount: number; todayCount: number; streak: number
  /** 今日集中した分（#265）。おきゃくさんはこれで決まる */
  todayMin?: number
  /** 家具・着せ替え・テーマの解放に数える、これまでの集中の分（25分で1回分、#265） */
  focusMin?: number
  status: 'happy'|'slightly_happy'|'normal'|'hungry'|'dying'
  updatedAt: string; happinessBonus: number
  unlocks: Unlocks
  mood: number; weight: number; form: Form
  /** 育ちの姿（#139）。直近7日間の世話で決まる */
  growth?: Growth
  /** 直近7日間の世話の点数（1分あたり 今日=7点…6日前=1点） */
  week?: Record<Care, number>
  /** 直近7日間の世話の分（重みなし、#265） */
  weekMin?: Record<Care, number>
  care: Record<Care, number>; lastCare: Care; petsLeft: number
  seenForms?: string[]
  /** 今日来ているおきゃくさん（#136）と、これまでに会ったおきゃくさん */
  guest?: string
  seenGuests?: string[]
  result?: CareResult
  /** 最後に集中を終えた時刻（まだなければ null） */
  lastDoneAt?: string | null
  /** 進行中の集中の開始時刻と予定の分数（進行中でなければ null、#242）。ほかの端末で集中中かを見分ける */
  pomodoroStartedAt?: string | null
  pomodoroPlannedMin?: number | null
}

// 前に見た育ちの姿（#139）。変わっていたら知らせる
const GROWTH_KEY = 'pomo-slime:last-growth'
// 数え方を「25分で1回分」にそろえた（#265）のを、この端末で知らせたか。
// そろえた直後に開くと、短い集中で育っていた姿が戻ることがあるので、そのときだけ理由を変えて知らせる
const COUNT_RULE_KEY = 'pomo-slime:count-rule'
const COUNT_RULE = 'minutes'

/** 解放に数える「回分」（25分で1回分）。focusMin がない古い返事のときは回数で数える */
function unlockUnits(s: Pick<SlimeData, 'focusMin' | 'pomodoroCount'>): number {
  return s.focusMin != null ? Math.floor(s.focusMin / FOCUS_UNIT_MIN) : s.pomodoroCount
}

// これより長く間が空いてから開いたら「おかえり」と迎える（#106）。毎日使う人には出ない長さ
const WELCOME_BACK_MS = 20 * 60 * 60 * 1000


// 集中を終えて回分が prev から next に増えたときに、新しく増えたものの名前
function newlyUnlocked(prev: number, next: number): string[] {
  return UNLOCK_RULES.filter(r => r.at > prev && r.at <= next).map(r => r.name)
}

const KIND_LABEL = { furniture: '家具', outfit: 'きせかえ', theme: '部屋のテーマ' } as const

export default function App() {
  const [authReady,    setAuthReady]    = useState(false)
  const [session,      setSession]      = useState<Session | null>(null)
  const [tab,          setTab]          = useState<Tab>('home')
  const [slime,        setSlime]        = useState<SlimeData | null>(null)
  const [notification, setNotification] = useState<string | null>(null)
  // 集中の開始を送り直しても記録できなかった（#205）。この回は数えられないので、集中中ずっと出しておく
  const [startFailed, setStartFailed] = useState(false)
  const [slimeAlert,   setSlimeAlert]   = useState(false)
  const [timerRunning, setTimerRunning] = useState(false)
  const [theme,        setTheme]        = useState('warm')
  const [look,         setLook]         = useState<Look | null>(null)
  // 今回の集中でする世話。最初は前回と同じものを選んでおく（そのまま1タップで始められるように）
  const [care,         setCare]         = useState<Care | null>(null)
  // スライムの反応（世話・触れ合いのあと）
  const [reaction,     setReaction]     = useState<{ key: number; text: string; ms?: number } | undefined>()
  // おかえりは1回開くごとに1度だけ（自動更新で何度も出さない）
  const welcomed = useRef(false)
  // きせかえ・へやの画面（開いているときはどちらのタブか）
  const [wardrobe,     setWardrobe]     = useState<WardrobeTab | null>(null)
  const [showBook,     setShowBook]     = useState(false)
  // 初めての人向けの案内。見たことがなければ出す（せっていからもう一度開ける）
  const [showGuide,    setShowGuide]    = useState(() => !hasSeenOnboarding())

  // 部屋のテーマは部屋の中の絵だけを変える。アクセント色は変えない（色の役割がテーマで入れ替わると、緑が「よい状態」なのか「森のテーマ」なのか分からなくなるため）

  // 開いたときの読み込み（設定・スライム）が送り直してもだめだったとき（#213）。あれば「もう一度」を出す
  const [loadError,    setLoadError]    = useState<{ what: 'config' | 'slime'; error: unknown } | null>(null)
  // 1回目が失敗して送り直している間（Render が起きるのを待っている）
  const [loadSlow,     setLoadSlow]     = useState(false)
  // 「もう一度」で設定の読み込みからやりなおすための番号
  const [initTry,      setInitTry]      = useState(0)

  // ログインの状態が変わった。別の人が入ったら、前の人の値（タイマー・ずかんなど）を消してから画面に出す（#340）。
  // タイマーは画面に出たときにこの端末の値を読むので、setSession より前に消す
  function acceptSession(s: Session | null) {
    if (s) {
      setAuthToken(s.access_token)
      if (switchOwner(s.user.id)) {
        setSlime(null)
        setLook(null)
        setTab('home')
        welcomed.current = false
      }
    } else {
      setAuthToken('')
    }
    setSession(s)
    setAuthReady(true)
  }

  // Supabase初期化 + 認証状態の監視。失敗したら少し待って送り直す（#213）
  useEffect(() => {
    let cancelled = false
    let unsubscribe: (() => void) | undefined
    withRetry(() => initSupabase(), { ...LOAD_RETRY, onRetry: () => { if (!cancelled) setLoadSlow(true) } }).then(sb => {
      if (cancelled) return
      setLoadSlow(false)
      sb.auth.getSession().then(({ data }) => {
        if (cancelled) return
        acceptSession(data.session)
      })
      const { data } = sb.auth.onAuthStateChange((_event, s) => acceptSession(s))
      unsubscribe = () => data.subscription.unsubscribe()
    }, e => {
      if (cancelled) return
      console.warn('設定の取得に失敗', e)
      setLoadSlow(false)
      setLoadError({ what: 'config', error: e })
    })
    return () => { cancelled = true; unsubscribe?.() }
  }, [initTry])

  // 前のお知らせのタイマーが残っていると、次のお知らせが途中で消えてしまうので、出すたびに前のタイマーを止める（#115）
  const notifTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const showNotif = useCallback((msg: string, ms = 3000) => {
    if (notifTimer.current) clearTimeout(notifTimer.current)
    setNotification(msg)
    notifTimer.current = setTimeout(() => setNotification(null), ms)
  }, [])

  // 久しぶりに開いたら、スライムが跳ねて迎える（#106）。弱っていても責めず、また一緒にやろうと誘うだけ。
  // 開いてから最初にスライムが届いたときに1度だけ見る（自動更新で何度も出さない）。
  // 届いたときに一緒に決めるので、届いたのを effect で見てから出し直さない（#293）
  const welcomeBack = useCallback((data: SlimeData) => {
    if (welcomed.current) return
    welcomed.current = true
    if (!data.lastDoneAt || Date.now() - new Date(data.lastDoneAt).getTime() < WELCOME_BACK_MS) return
    setReaction({ key: Date.now(), text: 'おかえり！', ms: 6000 })
    playSE('pet')
    showNotif(`${data.name}はまってたよ。いっしょにやろう`, 6000)
  }, [showNotif])

  const applySlime = useCallback((data: SlimeData) => {
    setSlime(data)
    setSlimeAlert(data.status === 'dying' || data.status === 'hungry')
    setLoadError(null)
    welcomeBack(data)
  }, [welcomeBack])

  const fetchSlime = useCallback(async () => {
    try {
      applySlime(await apiJson<SlimeData>('/api/slime'))
    } catch (e) {
      // 自動更新でも呼ばれるので、通知は出さず前の値を残す（最初の1回は loadSlime で扱う）
      console.warn('スライムの取得に失敗', e)
    }
  }, [applySlime])

  // 最初の1回。まだ何も出せていないので、送り直し、それでもだめなら「もう一度」を出す（#213）
  const loadSlime = useCallback(async () => {
    try {
      applySlime(await withRetry(() => apiJson<SlimeData>('/api/slime'), { ...LOAD_RETRY, onRetry: () => setLoadSlow(true) }))
    } catch (e) {
      console.warn('スライムの取得に失敗', e)
      setLoadError({ what: 'slime', error: e })
    } finally {
      setLoadSlow(false)
    }
  }, [applySlime])

  function retryLoad() {
    const what = loadError?.what
    setLoadError(null)
    if (what === 'config') setInitTry(n => n + 1)
    else loadSlime()
  }

  // 見た目（からだの色・頭の星の色・あたま、#121）
  const fetchLook = useCallback(async () => {
    const l = await apiJson<Look>('/api/look').catch(() => null)
    if (l) setLook(l)
  }, [])

  useEffect(() => {
    if (!session) return
    // サーバー（外の仕組み）から読む effect。setState は返事が届いてから（await のあと）なので、描きなおしは重ならない。
    // oxlint は async 関数の中の await の前後を見分けられず、同じ回の setState として数える（#293）
    // oxlint-disable-next-line react/set-state-in-effect -- サーバーから読み、setState は返事のあと
    loadSlime()
    fetchLook()
    apiJson<{ theme: string }>('/api/room').then(d => setTheme(d.theme)).catch(() => {})
    // 見えている間だけ1分ごとに取り直す。裏から戻ったらすぐ取り直す（#173）
    return startVisiblePolling(fetchSlime, 60_000)
  }, [session, fetchSlime, loadSlime, fetchLook])

  // 触れ合える時間（集中を終えて10分）が過ぎたら、次の取り直しを待たずにボタンを消す（#176）。
  // 取り直しを1分ごとにしたので、サーバーの値だけだと終わったあとも最大1分ボタンが残り、押すと断られるため
  const openUntil = petOpenUntil(slime?.lastDoneAt)
  const [petClosedAt, setPetClosedAt] = useState(0)
  // 1回だけ setTimeout で待つと、ためし用ページ（/try）で時計を早送りしたときや、端末が眠って起きたときにずれる。
  // 1秒ごとに今の時刻と比べる（#193）
  useEffect(() => {
    if (openUntil - Date.now() <= 0) return
    const t = setInterval(() => {
      if (Date.now() >= openUntil) { setPetClosedAt(openUntil); clearInterval(t) }
    }, 1000)
    return () => clearInterval(t)
  }, [openUntil])
  // petsLeft はサーバーが「取り直した時点で時間内か」を見て返す。ここでは、そのあと時間が切れたかだけを見る
  const petOpen = petClosedAt !== openUntil

  // 育ちの姿が前に開いたときと変わっていたら、理由が分かるように知らせる（#139）。
  // 日付が変わって古い日の世話が軽くなり、何もしていないのに姿が変わることがあるため
  const growth = slime?.growth
  const slimeName = slime?.name
  useEffect(() => {
    if (!growth) return
    const prev = readLocal(GROWTH_KEY) as Growth | null
    writeLocal(GROWTH_KEY, growth)
    const ruleChanged = readLocal(COUNT_RULE_KEY) !== COUNT_RULE
    writeLocal(COUNT_RULE_KEY, COUNT_RULE)
    if (!prev || prev === growth) return
    const name = FORM_BOOK.find(f => f.form === growth)?.name
    if (!name) return
    const up = growthStage(growth) >= growthStage(prev)
    setTimeout(() => showNotif(up
      ? `この1週間の世話で、${slimeName}は「${name}」になった！`
      : ruleChanged
        ? `集中は「25分で1回分」と数えるようにしたので、${slimeName}は「${name}」になった。集中した時間の分だけ育つよ`
        : `最近は集中が少なめなので、${slimeName}は「${name}」にもどった。また世話をすると育つよ`, 5000), 1200)
  }, [growth, slimeName, showNotif])

  // イラスト帳: 今の姿を「見た」として記録する。初めて見た姿なら知らせる
  useEffect(() => {
    if (!slime?.form) return
    markSeen('nonbiri')
    if (markSeen(slime.form) && slime.form !== 'nonbiri') {
      const name = FORM_BOOK.find(f => f.form === slime.form)?.name
      if (name) setTimeout(() => showNotif(`ずかんに「${name}」がのった`), 3200)
    }
  }, [slime?.form, showNotif])

  // 子コンポーネントからの通知（lib/api.ts の notify / notifyError）もここで表示する
  useEffect(() => onNotify(showNotif), [showNotif])

  async function handleWorkStart(durationMin: number) {
    playSE('start')
    setStartFailed(false)
    // 失敗しても作業は止めない。通信の失敗やサーバーのエラーなら少し待って送り直す（#205）。
    // それでもだめなら、この回は終わりの送信で断られるので、集中中も消えないお知らせで伝える
    try {
      const r = await withRetry(() => apiJson<{ startedAt: string; durationMin: number }>('/api/pomodoro/start', {
        method: 'POST',
        body: JSON.stringify({ durationMin, care: care ?? slime?.lastCare ?? 'food' }),
      }), START_RETRY)
      // このブラウザで始めた回として覚える。ほかの端末で始めた回と見分けるため（#242）
      rememberStart(r.startedAt)
      setSlime(s => s && { ...s, pomodoroStartedAt: r.startedAt, pomodoroPlannedMin: r.durationMin })
    } catch (e) {
      console.warn('集中の開始を記録できなかった', e)
      setStartFailed(true)
    }
  }

  // ほかの端末（PCとスマホなど）で集中している最中か（#242）。1分ごと・画面に戻ったときに取り直したスライムで見る
  const slimeRef = useRef(slime)
  useEffect(() => { slimeRef.current = slime })
  const isRunningElsewhere = useCallback(() => {
    const s = slimeRef.current
    return runningElsewhere(s?.pomodoroStartedAt, s?.pomodoroPlannedMin, lastStart(), Date.now())
  }, [])

  // 作業の途中でリセットしたとき（#328）。サーバーの開始の記録を消さないと、やめた回が進行中のまま残り、
  // 休憩の残り時間に触れ合えない（サーバーは進行中の回があれば触れ合いを断る）。
  // このブラウザで始めた回のときだけ送る。ほかの端末で始めなおした回は消さない
  async function handleWorkCancel() {
    const startedAt = ownStartToCancel(slimeRef.current?.pomodoroStartedAt, lastStart())
    if (!startedAt) return
    setSlime(s => s && { ...s, pomodoroStartedAt: null, pomodoroPlannedMin: null })
    try {
      const next = await withRetry(() => apiJson<SlimeData>('/api/pomodoro/cancel', {
        method: 'POST',
        body: JSON.stringify({ startedAt }),
      }), START_RETRY)
      setSlime(next)
    } catch (e) {
      // 届かなくても、やめたことはこの画面では済んでいる。次に始めれば上書きされる
      console.warn('集中をやめたことを記録できなかった', e)
    }
  }

  // 2つ目のタブで開いていても、ほかのタブが送った「終わった」の結果を受け取れるよう、早めに聞き始める（#239）
  useEffect(() => { listenForDone() }, [])

  // 集中を終えた瞬間: スライムが元気になったことと、増えたものを伝える。
  // 同じブラウザの2つのタブで開いていると、どちらのタブでも呼ばれる。送るのは1つのタブだけにし、
  // もう片方は送ったタブの結果を受け取って、同じお知らせを出す（#239）
  async function handlePomodoroComplete(_count: number, _durationMin: number, endAt: number) {
    const prev = slime
    setStartFailed(false)
    if (!(await claimDone(endAt))) {
      // ほかのタブが送っている。送り直し（合わせて20秒ほど）が終わるまで待ち、来なければ取り直す
      const msg = await waitForDone<SlimeData>(endAt, 40_000)
      const next = msg ? msg.slime : await apiJson<SlimeData>('/api/slime').catch(() => null)
      if (!next) return // 数えられなかった。お知らせは送ったタブで出している
      if (prev && next.pomodoroCount > prev.pomodoroCount) showCompleted(prev, next)
      else applySlime(next)
      return
    }
    // 通信の失敗やサーバーのエラーなら少し待って送り直す（#205）
    let next: SlimeData
    try {
      next = await withRetry(() => apiJson<SlimeData>('/api/pomodoro/done', { method: 'POST' }), DONE_RETRY)
    } catch (e) {
      // 「開始記録がない」と返ったら、すでに数えられているのかもしれない。
      // 送り直したときの前の送信が届いていた（#205）、ほかのタブが先に送っていた（#239）などのとき。
      // スライムを取り直して、回数が増えていれば数えられたものとして続ける
      const fresh = e instanceof ApiError && e.code === 'pomodoro_not_started'
        ? await apiJson<SlimeData>('/api/slime').catch(() => null) : null
      if (!fresh || !prev || fresh.pomodoroCount <= prev.pomodoroCount) {
        // 開始記録がない（リロードした等）か、時間が足りないと数えない
        announceDone(endAt, null)
        // 「時間が足りない」のは、たいてい別の端末で「はじめる」を押して開始が上書きされたとき（#242）。
        // 取り直して開始時刻がこのブラウザの回とちがえば、そう分かる言い方で伝える
        if (e instanceof ApiError && e.code === 'pomodoro_too_early') {
          const now = await apiJson<SlimeData>('/api/slime').catch(() => null)
          if (now) applySlime(now)
          if (now && restartedElsewhere(now.pomodoroStartedAt, lastStart())) {
            notifyError(new ApiError(e.status, 'pomodoro_restarted_elsewhere'))
            return
          }
        }
        notifyError(e)
        return
      }
      next = fresh
    }
    announceDone(endAt, next)
    showCompleted(prev, next)
  }

  function showCompleted(prev: SlimeData | null, next: SlimeData) {
    // 育ちの姿が変わったら、終わったときのお知らせで一緒に伝える（開いたときのお知らせとは重ねない）
    const grew = next.growth && prev?.growth && next.growth !== prev.growth ? FORM_BOOK.find(f => f.form === next.growth)?.name : undefined
    if (next.growth) writeLocal(GROWTH_KEY, next.growth)
    setSlime(next)
    const added  = prev ? newlyUnlocked(unlockUnits(prev), unlockUnits(next)) : []
    const msg = next.result ? careMessage(next.name, next.result) : `おつかれさま！${next.name}が元気になった`
    const parts = [msg]
    if (grew) parts.push(`${next.name}は「${grew}」に育った！`)
    if (added.length > 0) parts.push(`${added.join('・')}がふえた`)
    // 今日のおきゃくさんが来た（#136）
    const visitor = next.guest && !prev?.guest ? guestById(next.guest) : undefined
    if (visitor) parts.push(`${visitor.name}が あそびに きた！`)
    showNotif(parts.join('。'), grew || visitor ? 5000 : 3000)
    // 世話の音のあとに、増えたものがあればきらきら
    if (next.result) playSE(next.result.care)
    if (added.length > 0 || grew || visitor) setTimeout(() => playSE('unlock'), 700)
    setReaction({ key: Date.now(), text: next.result?.care === 'food' ? 'おいしい！' : next.result?.care === 'play' ? 'たのしかった！' : 'がんばった！' })
  }

  // 休憩中の触れ合い（なでる・話しかける、#112）。休憩が延びないよう、サーバーが回数と時間を絞っている。
  // どちらも同じ回数（合わせて3回）を使う。話しかけると、今の姿に合ったひとことが返る
  const talks = useRef(0)
  async function handlePet(kind: 'pet' | 'talk' = 'pet') {
    try {
      const next = await apiJson<SlimeData>('/api/pet', { method: 'POST' })
      setSlime(next)
      playSE('pet')
      setReaction(kind === 'talk'
        ? { key: Date.now(), text: talkLine(next.form, talks.current++), ms: 3500 }
        : { key: Date.now(), text: 'えへへ' })
    } catch (e) {
      notifyError(e)
      fetchSlime()
    }
  }

  function handleTabChange(t: Tab) {
    if (timerRunning && t !== 'home') { playSE('error'); showNotif('集中中です。終わるか止めると開けます'); return }
    if (t !== tab) playSE('tab')
    setTab(t)
  }

  async function handleLogout() {
    await getSupabase().auth.signOut()
    setSlime(null)
    setTab('home')
  }

  const currentTheme = THEMES.find(t => t.id === theme) ?? THEMES[0]

  const TABS: { id: Tab; icon: IconName; label: string; badge?: boolean }[] = [
    { id: 'home',     icon: 'slime', label: 'ホーム', badge: slimeAlert },
    { id: 'log',      icon: 'log',   label: 'きろく' },
    { id: 'settings', icon: 'gear',  label: 'せってい' },
  ]

  // 初期化待ち
  if (!authReady) return <LoadScreen error={loadError?.error} slow={loadSlow} onRetry={retryLoad} />

  // 未ログイン
  if (!session) return <AuthPage />

  // スライムデータ読み込み待ち
  if (!slime) return <LoadScreen error={loadError?.error} slow={loadSlow} onRetry={retryLoad} />

  return (
    <div className="room-bg" style={{
      backgroundImage: [
        `radial-gradient(circle, ${currentTheme.dot} 1px, transparent 1px)`,
        // ホームの部屋は自分で壁と床を描くので、背景の床の帯は出さない（境目が2本に見えるため）
        tab === 'home' && !timerRunning
          ? 'none'
          : `linear-gradient(to bottom, transparent 0%, transparent 71%, #5c3010 71%, #5c3010 73%, ${currentTheme.floor} 73%, ${currentTheme.floor} 100%)`,
      ].join(', '),
      backgroundSize: '14px 14px, 100% 100%',
      backgroundColor: currentTheme.wall,
    }}>

      {/* ヘッダー */}
      <header className="app-header">
        <h1 className="app-title"><Icon name="tomato" size="1.3em" className="app-logo" />ポモスライム</h1>
        <button onClick={handleLogout} className="pixel-btn app-logout">ログアウト</button>
      </header>

      {/* タブ（スマホでも1列に収まるよう、狭い画面ではアイコンの下に文字を出す） */}
      <nav className="app-tabs" aria-label="画面の切り替え">
        {TABS.map(t => {
          const active = tab === t.id
          const locked = timerRunning && t.id !== 'home'
          return (
            <button key={t.id} onClick={() => handleTabChange(t.id)}
              className={`pixel-btn app-tab${active ? ' is-active' : ''}${locked ? ' is-locked' : ''}`}
              aria-current={active ? 'page' : undefined}>
              <span className="app-tab-icon"><Icon name={t.icon} /></span>
              <span>{t.label}</span>
              {t.badge && !active && <span className="tab-dot is-alert" />}
              {timerRunning && t.id === 'home' && <span className="tab-dot is-running" />}
            </button>
          )
        })}
      </nav>

      {/* 主な中身（#287）。読み上げで「主な中身へ飛ぶ」ができるよう、上の帯・タブの並びと分ける。
          見た目は変えないため、main には飾りを付けない（中の要素がこれまでどおり並ぶ） */}
      <main>
      {/* 通知 */}
      {/* 読み上げソフトに伝わるよう、枠は常に置いておき、中身だけ入れ替える（#115） */}
      <div role="status" aria-live="polite">
        {notification && (
          <div style={{ position:'fixed', top:20, left:'50%', transform:'translateX(-50%)', fontFamily:'var(--ui-font)', fontSize:13, fontWeight:700, background:'var(--c-accent)', color:'var(--c-on-accent)', padding:'12px 22px', border:'3px solid var(--c-text)', boxShadow:'4px 4px 0 #000', zIndex:100, width:'max-content', maxWidth:'90vw', textAlign:'center', lineHeight:1.6 }}>
            {notification}
          </div>
        )}
      </div>

      {wardrobe && (
        <Suspense fallback={<Loading />}>
        <Wardrobe
          initialTab={wardrobe}
          focusMin={slime.focusMin ?? slime.pomodoroCount * FOCUS_UNIT_MIN}
          furniture={slime.unlocks?.furniture ?? []}
          themeId={theme}
          onThemeChange={setTheme}
          onOutfitChange={() => { fetchSlime(); fetchLook() }}
          onClose={() => setWardrobe(null)}
        />
        </Suspense>
      )}

      {showBook && (
        <Suspense fallback={<Loading />}>
          <SlimeBook bodyColor={look?.bodyColor} starColor={look?.starColor} serverSeen={slime?.seenForms} serverGuests={slime?.seenGuests} onClose={() => setShowBook(false)} />
        </Suspense>
      )}

      {showGuide && <Onboarding onDone={() => { markOnboardingSeen(); setShowGuide(false) }} />}

      {/* ホーム: 部屋とスライム、その下にタイマー。集中中はタイマーだけにする（VISION: 作業の邪魔をしない） */}
      {tab === 'home' && !timerRunning && (
        <div style={{ position:'relative', zIndex:2 }}>
          <Suspense fallback={<Loading />}>
          <SlimeRoom
            slime={slime}
            bodyColor={look?.bodyColor}
            starColor={look?.starColor}
            hatType={look?.hatType}
            themeId={theme}
            height="min(56vh, 520px)"
            onNameUpdate={name => setSlime(s => s ? { ...s, name } : s)}
            reaction={reaction}
            onOpenWardrobe={setWardrobe}
            onOpenBook={() => setShowBook(true)}
            growthHint={slime.week && slime.weekMin
              ? growthHint(slime.week, slime.weekMin, care ?? slime.lastCare ?? 'food', slime.todayCount ?? 0)
              : undefined}
          />
          </Suspense>
        </div>
      )}

      <div style={{ maxWidth:560, margin:'0 auto', padding: tab === 'home' && !timerRunning ? '16px 16px 48px' : '0 16px 48px', position:'relative', zIndex:2 }}>

        <div style={{ display: tab === 'home' ? 'flex' : 'none', flexDirection:'column', gap:14 }}>
          {/* 休憩中だけ、スライムと触れ合える */}
          {!timerRunning && slime.petsLeft > 0 && petOpen && (
            <div className="pet-row">
              <button onClick={() => handlePet('pet')} className="pixel-btn pet-btn">
                <Icon name="heart" size="1.1em" />なでる
              </button>
              <button onClick={() => handlePet('talk')} className="pixel-btn pet-btn">
                <Icon name="chat" size="1.1em" />話しかける
              </button>
              <span className="pet-left">休憩中だけ・あと{slime.petsLeft}回</span>
            </div>
          )}
          {/* 今回の世話。最後まで集中すると、この世話をしてあげられる */}
          {!timerRunning && (
            <div className="pixel-box care-pick" role="radiogroup" aria-label="今回の世話">
              <div className="care-pick-title">今回の世話</div>
              <div className="care-pick-row">
                {CARES.map(c => {
                  const on = (care ?? slime.lastCare ?? 'food') === c.id
                  return (
                    <button key={c.id} role="radio" aria-checked={on} onClick={() => { playSE('select'); setCare(c.id) }}
                      className={`pixel-btn care-btn${on ? ' is-on' : ''}`}>
                      <Icon name={c.icon} size="1.4em" />
                      <span className="care-name">{c.label}</span>
                      <span className="care-effect">{c.effect}</span>
                    </button>
                  )
                })}
              </div>
            </div>
          )}
          {startFailed && timerRunning && (
            <div className="pixel-box start-failed" role="alert">
              <span aria-hidden="true">⚠</span>
              <span>この回は記録できていません。「リセット」を押して、もう一度はじめてください</span>
            </div>
          )}
          <PomodoroTimer
            onPomodoroComplete={handlePomodoroComplete}
            onWorkStart={handleWorkStart}
            onWorkCancel={handleWorkCancel}
            isRunningElsewhere={isRunningElsewhere}
            pomodoroCount={slime.pomodoroCount}
            todayCount={slime.todayCount ?? 0}
            streak={slime.streak ?? 0}
            onRunningChange={setTimerRunning}
            startLabel={CARES.find(c => c.id === (care ?? slime.lastCare ?? 'food'))?.label}
            promise={carePromise(slime.name, care ?? slime.lastCare ?? 'food')}
          />
          {/* 次に増えるもの。続ける理由が1つ先に見えるようにする */}
          {!timerRunning && slime.unlocks?.next && (
            <div className="pixel-box home-next">
              あと<strong>{slime.unlocks.next.at * FOCUS_UNIT_MIN - (slime.focusMin ?? slime.pomodoroCount * FOCUS_UNIT_MIN)}分</strong>の集中で{KIND_LABEL[slime.unlocks.next.kind]}「{slime.unlocks.next.name}」がふえる
            </div>
          )}
        </div>

        {tab === 'log' && <Suspense fallback={<Loading />}><PomodoroLog /></Suspense>}

        {tab === 'settings' && (
          <Suspense fallback={<Loading />}>
            <Settings onGoSlime={() => handleTabChange('home')} onLogout={handleLogout} onShowGuide={() => setShowGuide(true)} />
          </Suspense>
        )}
      </div>
      </main>
    </div>
  )
}
