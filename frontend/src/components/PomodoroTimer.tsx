import { useState, useEffect, useRef } from 'react'

type Phase = 'work' | 'break'

interface Props {
  onPomodoroComplete: (count: number, durationMin: number) => void
  /** 作業フェーズを最初から始めるとき（再開ではなく）に呼ぶ。サーバーに開始を記録する */
  onWorkStart?: (durationMin: number) => void
  pomodoroCount: number
  /** 今日（日本時間）の完了回数 */
  todayCount: number
  /** 今続いている連続回数（途切れていれば0） */
  streak: number
  onBreakStart?: () => void
  /** 作業タイマーが動いているかどうかが変わったとき（作業中はほかのタブに移れないようにするため） */
  onRunningChange?: (running: boolean) => void
}

const BREAK_SEC = 5 * 60

function coinMultiplier(min: number): number {
  const dev = Math.abs(min - 25)
  return Math.max(0.2, 1 - dev * 0.04)
}

// 進行中のタイマーをブラウザに保存しておくキー（リロード・タブを閉じても続きから動くように）
const STORAGE_KEY = 'pomo-slime:timer'

interface SavedTimer {
  phase: Phase
  durationMin: number
  /** 動いているときの終了時刻（ミリ秒）。止まっているときは null */
  endAt: number | null
  /** 止まっているときの残り秒数 */
  seconds: number
}

function loadTimer(): SavedTimer | null {
  try {
    const t = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as SavedTimer | null
    if (!t || (t.phase !== 'work' && t.phase !== 'break')) return null
    return t
  } catch {
    return null
  }
}

function remainingSec(endAt: number): number {
  return Math.max(0, Math.ceil((endAt - Date.now()) / 1000))
}

/** フェーズ終了をブラウザ通知と短い音で知らせる（別タブで作業していても気づけるように） */
function announce(message: string) {
  if ('Notification' in window && Notification.permission === 'granted') {
    new Notification('ポモスライム', { body: message, icon: '/slime/idle.gif' })
  }
  try {
    const ctx = new AudioContext()
    ;[0, 0.18, 0.36].forEach((t, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'square'
      osc.frequency.value = [660, 880, 1320][i]
      gain.gain.value = 0.06
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + t)
      osc.stop(ctx.currentTime + t + 0.14)
    })
  } catch {
    // 音が出せない環境では何もしない
  }
}

export function PomodoroTimer({ onPomodoroComplete, onWorkStart, pomodoroCount, todayCount, streak, onBreakStart, onRunningChange }: Props) {
  // 前回の状態があれば引き継ぐ。動いていたなら、閉じていた間も時間は進んでいる
  const [saved] = useState(loadTimer)
  const [durationMin, setDurationMin] = useState(saved?.durationMin ?? 25)
  const [phase,   setPhase]   = useState<Phase>(saved?.phase ?? 'work')
  const [endAt,   setEndAt]   = useState<number | null>(saved?.endAt ?? null)
  const [seconds, setSeconds] = useState(saved ? (saved.endAt ? remainingSec(saved.endAt) : saved.seconds) : 25 * 60)
  const running = endAt !== null

  const workSec = durationMin * 60

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ phase, durationMin, endAt, seconds } satisfies SavedTimer))
  }, [phase, durationMin, endAt, seconds])

  useEffect(() => { onRunningChange?.(running && phase === 'work') }, [running, phase, onRunningChange])

  // 残り時間は「終了時刻 − 今」で毎回計算する。
  // 以前は1秒ごとに -1 していたため、別タブにいてブラウザが間引くと実時間より遅れていた
  const handlePhaseEndRef = useRef(handlePhaseEnd)
  useEffect(() => { handlePhaseEndRef.current = handlePhaseEnd })

  // 同じ終了時刻で2回フェーズ終了しないための印（再描画の前に次のtickが来ても二重に完了しない）
  const endedForRef = useRef<number | null>(null)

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
    document.title = running ? `${mm}:${ss} ${phase === 'work' ? '🍅' : '☕'} ポモスライム` : 'ポモスライム'
    return () => { document.title = 'ポモスライム' }
  }, [seconds, running, phase])

  function handlePhaseEnd() {
    if (phase === 'work') {
      announce('おつかれさま！休憩タイムです')
      onPomodoroComplete(pomodoroCount + 1, durationMin)
      onBreakStart?.()
      setPhase('break')
      setSeconds(BREAK_SEC)
      setEndAt(Date.now() + BREAK_SEC * 1000)
    } else {
      announce('休憩おわり。次のポモドーロをはじめよう')
      setPhase('work')
      setSeconds(workSec)
      setEndAt(null)
    }
  }

  function toggle() {
    if (running) {
      // 一時停止: 残り秒数を覚えて止める
      setSeconds(remainingSec(endAt!))
      setEndAt(null)
      return
    }
    // 作業フェーズを満タンの状態から始めるときだけ「開始」をサーバーに伝える（一時停止からの再開は除く）
    if (phase === 'work' && seconds === workSec) {
      onWorkStart?.(durationMin)
      // 終了の通知を出せるよう、最初のスタート時に許可をたずねる（ボタンを押した流れでないと聞けない）
      if ('Notification' in window && Notification.permission === 'default') Notification.requestPermission()
    }
    setEndAt(Date.now() + seconds * 1000)
  }
  function reset()  { setEndAt(null); setPhase('work'); setSeconds(workSec) }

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
  const color    = phase === 'work' ? 'var(--accent)' : 'var(--green)'
  const mult     = coinMultiplier(durationMin)
  const isOptimal = durationMin === 25

  return (
    <div className="pixel-box" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 18, padding: 28 }}>
      {/* フェーズ */}
      <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 14, color, letterSpacing: 2 }}>
        {phase === 'work' ? '🍅 作業タイム' : '☕ 休憩タイム'}
      </div>

      {/* 時間設定（停止中のみ） */}
      {!running && phase === 'work' && (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 13, color: 'var(--text-muted)' }}>作業時間を設定</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
            <button onClick={() => changeDuration(-5)} className="pixel-btn" style={{ padding: '8px 14px', fontSize: 14, background: '#1a0f06', color: 'var(--text-dim)', borderColor: 'var(--border)' }}>－</button>
            <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 22, color: 'var(--text)', minWidth: 60, textAlign: 'center' }}>
              {durationMin}<span style={{ fontSize: 13 }}>分</span>
            </div>
            <button onClick={() => changeDuration(5)} className="pixel-btn" style={{ padding: '8px 14px', fontSize: 14, background: '#1a0f06', color: 'var(--text-dim)', borderColor: 'var(--border)' }}>＋</button>
          </div>
          <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 11, color: isOptimal ? 'var(--green)' : 'var(--accent)' }}>
            {isOptimal ? '✦ 最高効率（25分）' : `コイン効率: ${Math.round(mult * 100)}%`}
          </div>
        </div>
      )}

      {/* カウントダウン */}
      <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 52, color: '#fff', letterSpacing: 4, textShadow: `0 0 24px ${color}`, lineHeight: 1 }}>
        {String(minutes).padStart(2, '0')}:{String(secs).padStart(2, '0')}
      </div>

      {/* プログレスバー */}
      <div style={{ display: 'flex' }}>
        {Array.from({ length: segments }).map((_, i) => (
          <div key={i} className="pixel-seg" style={{ background: i < filled ? color : '#2a1208' }} />
        ))}
      </div>

      {/* ボタン */}
      <div style={{ display: 'flex', gap: 12 }}>
        <button onClick={toggle} className="pixel-btn" style={{ padding: '13px 30px', fontSize: 14, background: running ? '#1a0f06' : color, color: running ? 'var(--text-dim)' : '#000', borderColor: color }}>
          {running ? '⏸ 一時停止' : '▶ スタート'}
        </button>
        <button onClick={reset} className="pixel-btn" style={{ padding: '13px 18px', fontSize: 13, background: '#1a0f06', color: 'var(--text-dim)', borderColor: 'var(--border)' }}>
          ↺ リセット
        </button>
      </div>

      <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 12, color: 'var(--text-muted)', textAlign: 'center', lineHeight: 2 }}>
        本日: <span style={{ color: 'var(--accent)' }}>{todayCount}</span> 回完了
        {streak >= 1 && (
          <span style={{ color: 'var(--green)' }}>
            &nbsp;🔥連続{streak}回{streak >= 2 && `（+${Math.min(10, (streak - 1) * 2)}コイン）`}
          </span>
        )}
      </div>
    </div>
  )
}
