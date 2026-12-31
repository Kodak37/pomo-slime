import { useState, useEffect, useEffectEvent, useRef } from 'react'
import { isSoundOn, playBeep } from '../lib/sound'
import { remainingSec, breakEndFor } from '../lib/timerMath'
import { Icon } from '../art/Icon'
import { getDailyGoal, onPrefsChange } from '../lib/prefs'
import { playSE } from '../lib/se'
import { useDialog } from '../lib/useDialog'
import { notifySupport, showNotification } from '../lib/notify'
import { readLocal, writeLocal } from '../lib/storage'

type Phase = 'work' | 'break'

interface Props {
  /** 作業が終わったとき。endAt はその回の終了時刻（同じ回をタブの間で見分けるため、#239） */
  onPomodoroComplete: (count: number, durationMin: number, endAt: number) => void
  /** 作業フェーズを最初から始めるとき（再開ではなく）に呼ぶ。サーバーに開始を記録する */
  onWorkStart?: (durationMin: number) => void
  /** 作業フェーズの途中でリセットしたとき。サーバーの開始の記録を消し、休憩の残りでまた触れ合えるようにする（#328） */
  onWorkCancel?: () => void
  pomodoroCount: number
  /** 今日（日本時間）の完了回数 */
  todayCount: number
  /** 今続いている連続回数（途切れていれば0） */
  streak: number
  onBreakStart?: () => void
  /** 作業タイマーが動いているかどうかが変わったとき（作業中はほかのタブに移れないようにするため） */
  onRunningChange?: (running: boolean) => void
  /** 今回の世話の名前（「ごはん」など）。「はじめる」が画面の外にあるとき、下に出す帯に入れる（#133） */
  startLabel?: string
  /** 集中中に出す「終わったら何の世話になるか」の1行（#147） */
  promise?: string
  /**
   * ほかの端末（PCとスマホなど）で集中している最中か（#242）。true なら「はじめる」の前に確かめる。
   * こちらで始めるとサーバーの開始が上書きされ、ほかの端末の回は数えられなくなるため
   */
  isRunningElsewhere?: () => boolean
}

const BREAK_SEC = 5 * 60


// 進行中のタイマーをブラウザに保存しておくキー（リロード・タブを閉じても続きから動くように）
const STORAGE_KEY = 'pomo-slime:timer'

interface SavedTimer {
  phase: Phase
  durationMin: number
  /** 動いているときの終了時刻（ミリ秒）。止まっているときは null */
  endAt: number | null
  /** 止まっているときの残り秒数（動いているときは使わないので 0） */
  seconds: number
}

function loadTimer(): SavedTimer | null {
  return parseTimer(readLocal(STORAGE_KEY))
}

function parseTimer(raw: string | null): SavedTimer | null {
  try {
    const t = JSON.parse(raw ?? 'null') as SavedTimer | null
    if (!t || (t.phase !== 'work' && t.phase !== 'break')) return null
    return t
  } catch {
    return null
  }
}

/**
 * フェーズ終了をブラウザ通知と短い音で知らせる（別タブで作業していても気づけるように）。
 * 通知が出せない端末（Android の Chrome など）でも例外は外に出さず、音だけ鳴らす（#316）
 */
function announce(message: string) {
  // 2つのタブで開いていても、通知が2つ並ばないよう同じ tag にする（あとのものが前のものに置きかわる、#239）
  // アイコンはホーム画面のアイコンと同じ止まった絵（#362。前は動く GIF で約116KB）
  showNotification('ポモスライム', { body: message, icon: '/app/icon-192.png', tag: 'pomo-slime-phase' })
  if (isSoundOn()) playBeep()
}

/** ほかの端末で集中しているときに、こちらで始めなおすかを確かめる窓（#242） */
function RestartConfirm({ onYes, onNo }: { onYes: () => void; onNo: () => void }) {
  // 開いたら窓の中にフォーカス・Tab は窓の中で回る・Escape で閉じる（「いいえ」と同じ）・閉じたら「はじめる」に戻る（#230）
  const dialogRef = useDialog(onNo)
  return (
    <div ref={dialogRef} tabIndex={-1} className="onb-overlay" role="dialog" aria-modal="true" aria-label="ほかの画面で集中しています" data-testid="restart-confirm">
      <div className="pixel-box onb-box">
        <h2 className="onb-title"><Icon name="timer" size="1.1em" />ほかの画面で集中しています</h2>
        <p className="onb-body">こちらで始めなおしますか？<br />始めなおすと、ほかの画面の今の回は数えられなくなります。</p>
        <div className="onb-actions">
          <button onClick={onNo} className="pixel-btn btn-ghost">いいえ</button>
          <button onClick={onYes} className="pixel-btn timer-main" data-autofocus>はい、始めなおす</button>
        </div>
      </div>
    </div>
  )
}

export function PomodoroTimer({ onPomodoroComplete, onWorkStart, onWorkCancel, pomodoroCount, todayCount, streak, onBreakStart, onRunningChange, startLabel, promise, isRunningElsewhere }: Props) {
  // 前回の状態があれば引き継ぐ。動いていたなら、閉じていた間も時間は進んでいる
  const [saved] = useState(loadTimer)
  const [durationMin, setDurationMin] = useState(saved?.durationMin ?? 25)
  // 1日の目標回数（設定タブで変えられる）。空き枠のトマトの数になる
  const [dailyGoal, setDailyGoalState] = useState(getDailyGoal)
  useEffect(() => onPrefsChange(() => setDailyGoalState(getDailyGoal())), [])
  const [phase,   setPhase]   = useState<Phase>(saved?.phase ?? 'work')
  const [endAt,   setEndAt]   = useState<number | null>(saved?.endAt ?? null)
  const [seconds, setSeconds] = useState(saved ? (saved.endAt ? remainingSec(saved.endAt) : saved.seconds) : 25 * 60)
  const running = endAt !== null

  const workSec = durationMin * 60

  // 動いている間の残り秒数は終了時刻から決まるので、0 にして書き直さない。
  // 1秒ごとに書くと、ほかのタブにも1秒ごとに「変わった」が届いて、タブどうしで書き合ってしまう（#239）
  const pausedSeconds = endAt === null ? seconds : 0
  useEffect(() => {
    writeLocal(STORAGE_KEY, JSON.stringify({ phase, durationMin, endAt, seconds: pausedSeconds } satisfies SavedTimer))
  }, [phase, durationMin, endAt, pausedSeconds])

  // 同じ終了時刻で2回フェーズ終了しないための印（再描画の前に次のtickが来ても二重に完了しない）
  const endedForRef = useRef<number | null>(null)

  // ほかのタブで先に終わった回を、こちらでも「終わった」として扱う。
  // いつも最新の props（今日の回数・長さ）で呼ぶため、effect の外の値を読む useEffectEvent にする（#293）
  const finishWorkFromOtherTab = useEffectEvent((doneEndAt: number) => finishWork(doneEndAt))

  // ほかのタブで始めた・止めた・リセットした・終わったのを、このタブにも映す（#239）。
  // localStorage の storage イベントは、書いたタブ以外にだけ届く
  const current = useRef({ phase, endAt })
  useEffect(() => { current.current = { phase, endAt } })
  useEffect(() => {
    function onStorage(e: StorageEvent) {
      // ためし用ページ（/try）は保存する名前の前に try: が付くので、末尾で見る
      if (e.key !== null && !e.key.endsWith(STORAGE_KEY)) return
      const t = loadTimer()
      if (!t) return
      const cur = current.current
      // こちらで数えていた作業の回が、ほかのタブで先に終わった。こちらでも「終わった」として扱う
      // （送るのは1つのタブだけ。こちらは結果を受け取る側になる、App の handlePomodoroComplete）
      if (cur.phase === 'work' && cur.endAt !== null && t.phase === 'break' && endedForRef.current !== cur.endAt) {
        endedForRef.current = cur.endAt
        finishWorkFromOtherTab(cur.endAt)
      }
      setPhase(t.phase)
      setDurationMin(t.durationMin)
      setEndAt(t.endAt)
      setSeconds(t.endAt ? remainingSec(t.endAt) : t.seconds)
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  useEffect(() => { onRunningChange?.(running && phase === 'work') }, [running, phase, onRunningChange])

  // 残り時間は「終了時刻 − 今」で毎回計算する。
  // 以前は1秒ごとに -1 していたため、別タブにいてブラウザが間引くと実時間より遅れていた
  const handlePhaseEndRef = useRef(handlePhaseEnd)
  useEffect(() => { handlePhaseEndRef.current = handlePhaseEnd })

  // スペースキーでスタート／一時停止（作業タブが見えているときだけ）。
  // ボタンや入力欄にフォーカスがあるときは、そちらの操作を優先して何もしない
  const cardRef = useRef<HTMLDivElement>(null)
  const toggleRef = useRef(toggle)
  useEffect(() => { toggleRef.current = toggle })
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.code !== 'Space' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el?.closest('button, a, input, textarea, select, [contenteditable="true"]')) return
      if (!cardRef.current || cardRef.current.offsetParent === null) return // 別のタブを表示中
      e.preventDefault() // ページのスクロールを止める
      toggleRef.current()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    if (endAt === null) return
    const tick = () => {
      const left = remainingSec(endAt)
      setSeconds(left)
      if (left <= 0 && endedForRef.current !== endAt) {
        endedForRef.current = endAt
        handlePhaseEndRef.current()
      }
    }
    tick()
    const id = setInterval(tick, 250)
    return () => clearInterval(id)
  }, [endAt])

  // 残り時間をタブのタイトルにも出す（別タブからでも見える）
  useEffect(() => {
    const mm = String(Math.floor(seconds / 60)).padStart(2, '0')
    const ss = String(seconds % 60).padStart(2, '0')
    document.title = running ? `${mm}:${ss} ${phase === 'work' ? '作業' : '休憩'} | ポモスライム` : 'ポモスライム'
    return () => { document.title = 'ポモスライム' }
  }, [seconds, running, phase])

  // 作業の回が終わったことを App に伝える（このタブで気づいたときも、ほかのタブで先に終わったときも）
  function finishWork(doneEndAt: number) {
    onPomodoroComplete(pomodoroCount + 1, durationMin, doneEndAt)
    onBreakStart?.()
  }

  function handlePhaseEnd() {
    // 記録と画面の切りかえを先に、知らせる（通知・音）のは最後にする。
    // 通知や音で何が起きても、集中した回は必ず記録する（#316）
    if (phase === 'work') {
      const doneEndAt = endAt ?? Date.now()
      finishWork(doneEndAt)
      const breakEnd = breakEndFor(doneEndAt, Date.now(), BREAK_SEC)
      setPhase('break')
      setSeconds(remainingSec(breakEnd))
      setEndAt(breakEnd)
      announce('おつかれさま！休憩タイムです')
    } else {
      setPhase('work')
      setSeconds(workSec)
      setEndAt(null)
      announce('休憩おわり。次のポモドーロをはじめよう')
    }
  }

  function toggle() {
    // 始めたときの音は App（世話を送るところ）で鳴らす。ここは一時停止・再開だけ
    if (running || seconds !== workSec || phase !== 'work') playSE('tap')
    if (running) {
      // 一時停止: 残り秒数を覚えて止める
      setSeconds(remainingSec(endAt!))
      setEndAt(null)
      return
    }
    // 作業フェーズを満タンの状態から始めるときだけ「開始」をサーバーに伝える（一時停止からの再開は除く）
    if (phase === 'work' && seconds === workSec) {
      // ほかの端末で集中中なら、上書きしてよいかを先に確かめる（#242）
      if (isRunningElsewhere?.()) { setAskRestart(true); return }
      startFresh()
      return
    }
    setEndAt(Date.now() + seconds * 1000)
  }

  /** 作業フェーズを最初から始める */
  function startFresh() {
    onWorkStart?.(durationMin)
    // 終了の通知を出せるよう、最初のスタート時に許可をたずねる（ボタンを押した流れでないと聞けない）。
    // 通知が出せない端末では、許可しても意味がないので聞かない（#316）
    if ('Notification' in window && Notification.permission === 'default' && notifySupport() === 'ok') {
      Promise.resolve(Notification.requestPermission()).catch(() => { /* 聞けなくても始める */ })
    }
    setEndAt(Date.now() + workSec * 1000)
  }
  const [askRestart, setAskRestart] = useState(false)
  // 「はじめる」ボタンが画面に見えているか。見えていないときだけ、画面の下に始める帯を出す（#133）。
  // 帯の高さぶん下を狭めて判定し、ボタンが帯に隠れている間は帯を出したままにする
  const mainBtnRef = useRef<HTMLButtonElement>(null)
  const [mainVisible, setMainVisible] = useState(true)
  useEffect(() => {
    const el = mainBtnRef.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setMainVisible(e.isIntersecting), { rootMargin: '0px 0px -84px 0px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])

  function reset() {
    playSE('tap')
    // 作業の途中でやめたら、サーバーにも伝える（#328）。送るかどうかは App がサーバーの開始と比べて決める
    if (phase === 'work') onWorkCancel?.()
    setEndAt(null); setPhase('work'); setSeconds(workSec)
  }

  // 設定ボタンは停止中の作業フェーズしか表示されないので、残り時間も一緒に更新してよい
  function changeDuration(delta: number) {
    const next = Math.min(60, Math.max(5, durationMin + delta))
    setDurationMin(next)
    setSeconds(next * 60)
  }

  const minutes = Math.floor(seconds / 60)
  const secs    = seconds % 60
  const total   = phase === 'work' ? workSec : BREAK_SEC
  const elapsed = total - seconds
  const segments = 20
  const filled   = Math.floor((elapsed / total) * segments)
  const isWork   = phase === 'work'
  // 今日のトマト: 目安の4個（1セット）までは空き枠も見せ、超えたら増やす。画面が崩れないよう12個まで
  const slots = Math.min(12, Math.max(dailyGoal, todayCount))

  // 帯は、作業フェーズを最初から始められるときだけ出す（集中中・休憩中・一時停止中は出さない）
  const showStartBar = !!startLabel && !running && isWork && seconds === workSec && !mainVisible

  return (
    <>
    <div ref={cardRef} className={`pixel-box timer-card ${isWork ? 'is-work' : 'is-break'} ${running ? 'is-running' : ''}`}>
      <div className="timer-phase"><Icon name={isWork ? 'timer' : 'cup'} size="1.1em" />{isWork ? '作業タイム' : '休憩タイム'}</div>

      <div className="timer-digits" aria-live="off">
        {String(minutes).padStart(2, '0')}:{String(secs).padStart(2, '0')}
      </div>

      {/* 集中中だけ、終わったら何の世話になるかを小さく出す（#147）。スライムの絵は出さない */}
      {running && isWork && promise && <div className="timer-promise">{promise}</div>}

      {/* 読み上げでも何の進み具合か分かるよう、名前と残り時間を付ける（#283） */}
      <div className="timer-bar" role="progressbar" aria-label={isWork ? '作業の進み具合' : '休憩の進み具合'}
        aria-valuemin={0} aria-valuemax={total} aria-valuenow={elapsed} aria-valuetext={`のこり ${minutes}分${secs}秒`}>
        {Array.from({ length: segments }).map((_, i) => (
          <div key={i} className={`pixel-seg ${i < filled ? 'is-on' : ''}`} />
        ))}
      </div>

      <div className="timer-actions">
        <button ref={mainBtnRef} onClick={toggle} className={`pixel-btn timer-main ${running ? 'is-pause' : ''}`}>
          {running ? '⏸ 一時停止' : '▶ はじめる'}<kbd className="kbd-hint">Space</kbd>
        </button>
        <button onClick={reset} className="pixel-btn btn-ghost">↺ リセット</button>
      </div>

      {/* 時間設定（停止中の作業フェーズのみ）。スタート後は消して、時間だけに集中できるようにする */}
      {!running && isWork && (
        <div className="timer-duration">
          <span className="timer-label">作業時間</span>
          <button onClick={() => changeDuration(-5)} className="pixel-btn btn-ghost btn-step" aria-label="5分へらす">－</button>
          <span className="timer-duration-value">{durationMin}<small>分</small></span>
          <button onClick={() => changeDuration(5)} className="pixel-btn btn-ghost btn-step" aria-label="5分ふやす">＋</button>
        </div>
      )}

      <div className="timer-today">
        <span className="timer-label">今日</span>
        {/* 名前（aria-label）は役割のある要素にしか付けられないので、絵としてまとめる（#283） */}
        <span className="tomatoes" role="img" aria-label={`今日 ${todayCount} 回完了`}>
          {Array.from({ length: slots }).map((_, i) => (
            <span key={i} className={i < todayCount ? 'tomato is-done' : 'tomato'}><Icon name="tomato" size={16} /></span>
          ))}
          {todayCount > slots && <span className="tomato-more">+{todayCount - slots}</span>}
        </span>
        {streak >= 1 && (
          <span className="timer-streak">
            <Icon name="fire" size="1em" className="icon-inline" />連続{streak}回
          </span>
        )}
      </div>
    </div>
      {askRestart && (
        <RestartConfirm
          onYes={() => { setAskRestart(false); startFresh() }}
          onNo={() => { playSE('tap'); setAskRestart(false) }}
        />
      )}
      {showStartBar && (
        <div className="start-bar">
          <button onClick={toggle} className="pixel-btn timer-main start-bar-btn">
            ▶ {startLabel}で はじめる<small>{durationMin}分</small>
          </button>
        </div>
      )}
    </>
  )
}
