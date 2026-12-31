import { useState, useEffect, useMemo } from 'react'
import { apiJson, notifyError } from '../lib/api'
import { careCounts, countByDay, dayKey, heatLevel, heatmapWeeks, jstParts, jstStartOfDay, periodStart, streakDays, type Period } from '../lib/logStats'
import { Icon } from '../art/Icon'
import { CARES } from '../lib/care'

interface Log {
  id: number
  durationMin: number
  coinsEarned: number
  completedAt: string
  /** その回にした世話。世話を選ぶようになる前の記録は空 */
  care?: string
}

/** これまでの記録の合計（#253）。/api/logs は新しい1000件までなので、「全期間」の数字はサーバーで数えたこれを出す */
interface LogSummary {
  count: number
  minutes: number
  care: { food: number; play: number; train: number }
}

type CareCount = ReturnType<typeof careCounts>

const CARE_BY_ID = Object.fromEntries(CARES.map(c => [c.id, c]))

// ── 世話の内訳（#100）: どの世話をどれだけしたか。姿は世話の偏りで変わるので、育て方の振り返りになる ──
function CareBreakdown({ counts }: { counts: CareCount }) {
  const top = CARES.reduce((a, b) => (counts[b.id] > counts[a.id] ? b : a))
  return (
    <div className="pixel-box" style={{ padding: '16px 20px' }}>
      <div style={{ fontFamily: 'var(--ui-font)', fontSize: 12, color: 'var(--c-text-sub)', marginBottom: 12 }}>世話の内訳</div>
      {counts.total === 0 ? (
        <div style={{ fontFamily: 'var(--ui-font)', fontSize: 11, color: 'var(--c-text-faint)' }}>
          この期間は、まだ世話をしていません
        </div>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {CARES.map(c => {
              const n = counts[c.id]
              const pct = Math.round((n / counts.total) * 100)
              return (
                <div key={c.id} className="log-care-row">
                  <span className="log-care-name"><Icon name={c.icon} size="1.1em" className="icon-inline" />{c.label}</span>
                  <span className="log-care-bar"><span style={{ width: `${pct}%` }} /></span>
                  <span className="log-care-count">{n}回</span>
                </div>
              )
            })}
          </div>
          <div style={{ fontFamily: 'var(--ui-font)', fontSize: 11, color: 'var(--c-text-faint)', marginTop: 10 }}>
            いちばん多いのは「{top.label}」。{top.effect}
          </div>
        </>
      )}
    </div>
  )
}

const PERIOD_LABELS: { id: Period; label: string }[] = [
  { id: 'today', label: '今日' },
  { id: 'week',  label: '今週' },
  { id: 'month', label: '今月' },
  { id: 'all',   label: '全期間' },
]

function fmt(iso: string) {
  const d = new Date(iso)
  return `${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}

function BarChart({ data, labels, color }: { data: number[]; labels: string[]; color: string }) {
  const max = Math.max(...data, 1)
  return (
    <div style={{ display: 'flex', alignItems: 'flex-end', gap: 2, height: 70 }}>
      {data.map((v, i) => (
        <div key={i} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
          <div style={{
            width: '100%',
            height: `${Math.round((v / max) * 50)}px`,
            minHeight: v > 0 ? 2 : 0,
            background: v > 0 ? color : 'rgba(255,255,255,0.06)',
            imageRendering: 'pixelated',
          }} />
          <div style={{ fontFamily: 'var(--ui-font)', fontSize: 10, color: labels[i] ? 'var(--c-text-faint)' : 'transparent', lineHeight: 1 }}>
            {labels[i] || '·'}
          </div>
        </div>
      ))}
    </div>
  )
}

// ── 12週間の記録（1マス=1日）。GitHubの草のように、続けた日が一目で分かる ──
const WEEKS = 12

function Heatmap({ logs }: { logs: Log[] }) {
  const counts = useMemo(() => countByDay(logs.map(l => l.completedAt)), [logs])

  // 日の区切りはタイマーの「今日」と同じ日本時間（#344）。
  // 「今日」は画面を開いたときに1度だけ決める。描くたびに作ると、同じ画面の中で今日のマスが変わりうるため（#293）。
  // 記録も開いたときに1度だけ読むので、それとそろう
  const [today] = useState(() => jstStartOfDay(new Date()))
  const cols = heatmapWeeks(today, WEEKS).map(week =>
    week.map(day => ({ day, n: counts.get(dayKey(day)) ?? 0, future: day > today })))
  const activeDays = cols.flat().filter(c => c.n > 0).length

  return (
    <div className="pixel-box log-card">
      <div className="log-title">12週間の記録 <span className="log-sub">{activeDays}日 続けた</span></div>
      <div className="heatmap" role="img" aria-label={`直近12週間でポモドーロをした日は${activeDays}日`}>
        <div className="heatmap-dows">{['月', '', '水', '', '金', '', '日'].map((d, i) => <span key={i}>{d}</span>)}</div>
        {cols.map((col, w) => (
          <div key={w} className="heatmap-col">
            {col.map(c => (
              <span key={c.day.getTime()}
                className={`heat-cell lv${heatLevel(c.n)}${c.future ? ' is-future' : ''}${c.day.getTime() === today.getTime() ? ' is-today' : ''}`}
                title={`${jstParts(c.day).month + 1}/${jstParts(c.day).date} ${c.n}回`} />
            ))}
          </div>
        ))}
      </div>
      <div className="heatmap-legend">
        <span>少</span>{[0, 1, 2, 3].map(l => <span key={l} className={`heat-cell lv${l}`} />)}<span>多</span>
      </div>
    </div>
  )
}

/** 全期間の記録が多くて、グラフや履歴に新しい分しか入っていないときの一言 */
function PartialNote({ n }: { n: number }) {
  return (
    <div style={{ fontFamily: 'var(--ui-font)', fontSize: 10, color: 'var(--c-text-faint)', marginTop: 8 }}>
      新しい{n}回ぶんで数えています
    </div>
  )
}

export function PomodoroLog() {
  const [logs, setLogs] = useState<Log[]>([])
  const [summary, setSummary] = useState<LogSummary | null>(null)
  const [period, setPeriod] = useState<Period>('week')

  useEffect(() => {
    apiJson<Log[]>('/api/logs').then(setLogs).catch(notifyError)
    apiJson<LogSummary>('/api/logs/summary').then(setSummary).catch(notifyError)
  }, [])

  const filtered = useMemo(() => {
    const since = periodStart(period)
    return logs.filter(l => new Date(l.completedAt) >= since)
  }, [logs, period])

  // ストリーク（全ログ対象・今日から遡る）
  const streak = useMemo(() => streakDays(logs.map(l => l.completedAt)), [logs])

  // 時間帯別（0〜23時）。本人の生活の時刻で見るので、端末の時刻のまま（#344）
  const hourData = useMemo(() => {
    const arr = Array(24).fill(0)
    filtered.forEach(l => { arr[new Date(l.completedAt).getHours()]++ })
    return arr
  }, [filtered])

  // 曜日別（月〜日）。同じく端末の時刻のまま（#344）
  const dowData = useMemo(() => {
    const arr = Array(7).fill(0)
    filtered.forEach(l => { arr[new Date(l.completedAt).getDay()]++ })
    return [1,2,3,4,5,6,0].map(i => arr[i])
  }, [filtered])

  // 「全期間」はサーバーで数えた合計を使う（一覧は新しい1000件までなので、数えると1000回で止まる。#253）
  const useSummary    = period === 'all' && summary !== null
  const totalSessions = useSummary ? summary.count : filtered.length
  const totalMin      = useSummary ? summary.minutes : filtered.reduce((s, l) => s + l.durationMin, 0)
  const careCount = useMemo<CareCount>(() => {
    if (period === 'all' && summary) {
      const c = summary.care
      return { ...c, total: c.food + c.play + c.train }
    }
    return careCounts(filtered.map(l => l.care ?? ''))
  }, [period, summary, filtered])
  // グラフと履歴は受け取った分（新しい1000件まで）で描くので、全期間でそれより多いときは一言そえる
  const partial = period === 'all' && summary !== null && summary.count > logs.length

  // 時間帯ラベル（6時間おき）
  const hourLabels = Array.from({ length: 24 }, (_, i) => i % 6 === 0 ? `${i}` : '')

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>

      {/* 期間フィルタ */}
      <div style={{ display: 'flex', gap: 6 }}>
        {PERIOD_LABELS.map(p => (
          <button
            key={p.id}
            onClick={() => setPeriod(p.id)}
            className="pixel-btn"
            style={{
              flex: 1, padding: '9px 4px', fontSize: 11,
              background:   period === p.id ? 'var(--c-accent)' : 'var(--c-surface-2)',
              color:        period === p.id ? 'var(--c-on-accent)'          : 'var(--c-text-sub)',
              borderColor:  period === p.id ? 'var(--c-accent)' : 'var(--c-line)',
            }}
          >
            {p.label}
          </button>
        ))}
      </div>

      <Heatmap logs={logs} />

      {/* サマリーカード */}
      <div className="pixel-box" style={{ padding: '16px 20px' }}>
        <div style={{ fontFamily: 'var(--ui-font)', fontSize: 12, color: 'var(--c-text-sub)', marginBottom: 14 }}>サマリー</div>
        <div style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          {[
            { label: '完了',   value: `${totalSessions}回`,  color: 'var(--c-accent)' },
            { label: '時間',   value: `${totalMin}分`,        color: 'var(--c-accent)' },
            { label: '連続',   value: <><Icon name="fire" size="1em" className="icon-inline icon-fire" />{streak}日</>,        color: 'var(--c-good)' },
          ].map(item => (
            <div key={item.label}>
              <div style={{ fontFamily: 'var(--ui-font)', fontSize: 10, color: 'var(--c-text-faint)', marginBottom: 5 }}>{item.label}</div>
              <div style={{ fontFamily: 'var(--num-font)', fontSize: 17, color: item.color }}>{item.value}</div>
            </div>
          ))}
        </div>
      </div>

      <CareBreakdown counts={careCount} />

      {/* 時間帯グラフ */}
      <div className="pixel-box" style={{ padding: '16px 20px' }}>
        <div style={{ fontFamily: 'var(--ui-font)', fontSize: 12, color: 'var(--c-text-sub)', marginBottom: 12 }}>時間帯別（0〜23時）</div>
        <BarChart data={hourData} labels={hourLabels} color="var(--c-accent)" />
        {partial && <PartialNote n={logs.length} />}
      </div>

      {/* 曜日別グラフ */}
      <div className="pixel-box" style={{ padding: '16px 20px' }}>
        <div style={{ fontFamily: 'var(--ui-font)', fontSize: 12, color: 'var(--c-text-sub)', marginBottom: 12 }}>曜日別</div>
        <BarChart data={dowData} labels={['月','火','水','木','金','土','日']} color="var(--c-accent)" />
        {partial && <PartialNote n={logs.length} />}
      </div>

      {/* ポモドーロ履歴 */}
      <div className="pixel-box" style={{ padding: '16px 20px' }}>
        <div style={{ fontFamily: 'var(--ui-font)', fontSize: 12, color: 'var(--c-text-sub)', marginBottom: 14 }}>ポモドーロ履歴</div>
        {partial && <div style={{ marginTop: -6, marginBottom: 10 }}><PartialNote n={logs.length} /></div>}
        {filtered.length === 0 ? (
          <div style={{ fontFamily: 'var(--ui-font)', fontSize: 11, color: 'var(--c-text-faint)', textAlign: 'center', padding: 20 }}>
            まだ記録がありません
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
            {filtered.map(l => {
              return (
                <div key={l.id} style={{
                  display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  padding: '10px 12px',
                  background: 'rgba(0,0,0,0.2)',
                  border: '1px solid var(--c-line)',
                }}>
                  <div style={{ fontFamily: 'var(--ui-font)', fontSize: 11, color: 'var(--c-text-faint)' }}>{fmt(l.completedAt)}</div>
                  <div style={{ fontFamily: 'var(--ui-font)', fontSize: 11, color: 'var(--c-text-sub)', display: 'flex', gap: 12, alignItems: 'center' }}>
                    {l.care && CARE_BY_ID[l.care] && (
                      <span><Icon name={CARE_BY_ID[l.care].icon} size="1em" className="icon-inline" />{CARE_BY_ID[l.care].label}</span>
                    )}
                    <span>{l.durationMin}分</span>
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

    </div>
  )
}
