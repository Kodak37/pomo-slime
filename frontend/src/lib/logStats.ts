// ログタブの集計。画面から切り離してテストできるようにしている（src/lib/logStats.test.ts）
//
// 日の区切りは日本時間（#344）。タイマーの「今日○回」・育ち・おきゃくさん・連続日数は
// サーバーが日本時間で数えているので、きろくのマス・期間・連続も日本時間にそろえる。
// そろえないと、日本の外の端末では「タイマーは今日1回、きろくの今日のマスは3回」のように食いちがう。
// 時間帯と曜日のグラフ・履歴の時刻は、本人の生活の時刻で見るものなので端末の時刻のまま（PomodoroLog.tsx）。
// 日本には夏時間がないので、日本時間は UTC+9 で固定にしてよい。

const DAY_MS = 86_400_000
const JST_OFFSET_MS = 9 * 60 * 60 * 1000

/** 日本時間の年・月（0はじまり）・日・曜日（日曜=0） */
export function jstParts(d: Date): { year: number; month: number; date: number; day: number } {
  const s = new Date(d.getTime() + JST_OFFSET_MS)
  return { year: s.getUTCFullYear(), month: s.getUTCMonth(), date: s.getUTCDate(), day: s.getUTCDay() }
}

/** 日本時間の y年 m月（0はじまり）d日 0時の瞬間 */
function jstMidnightOf(year: number, month: number, date: number): Date {
  return new Date(Date.UTC(year, month, date) - JST_OFFSET_MS)
}

/** その瞬間を含む日（日本時間）の0時 */
export function jstStartOfDay(d: Date): Date {
  const p = jstParts(d)
  return jstMidnightOf(p.year, p.month, p.date)
}

/** 日本時間の日付で日を区別するキー（時刻は無視） */
export function dayKey(d: Date): string {
  const p = jstParts(d)
  return `${p.year}-${p.month}-${p.date}`
}

/** 12週間の記録マスの色の段階: 0回 / 1回 / 2〜3回 / 4回以上 */
export function heatLevel(n: number): 0 | 1 | 2 | 3 {
  return n <= 0 ? 0 : n === 1 ? 1 : n <= 3 ? 2 : 3
}

/** 完了時刻の一覧から、日ごとの回数を数える */
export function countByDay(completedAt: string[]): Map<string, number> {
  const m = new Map<string, number>()
  completedAt.forEach(t => { const k = dayKey(new Date(t)); m.set(k, (m.get(k) ?? 0) + 1) })
  return m
}

/** 何日続けているか（日本時間の日で数える）。今日まだしていなくても、昨日まで続いていれば数える（今日の途中で0にしないため） */
export function streakDays(completedAt: string[], today: Date = new Date()): number {
  const days = new Set(completedAt.map(t => dayKey(new Date(t))))
  const start = jstStartOfDay(today).getTime()
  let count = 0
  for (let i = 0; i < 365; i++) {
    if (days.has(dayKey(new Date(start - i * DAY_MS)))) count++
    else if (i > 0) break
  }
  return count
}

/**
 * 記録マスの各列（週）の日付。各日は日本時間の0時の瞬間。月曜はじまりで、最後の列が今週。
 * 画面に出す月日は jstParts で読む（端末の getDate() は日本の外だと前の日になる）
 */
export function heatmapWeeks(today: Date, weeks: number): Date[][] {
  const base = jstStartOfDay(today).getTime()
  const mondayOffset = (jstParts(today).day + 6) % 7 // 月曜=0
  const start = base - (mondayOffset + (weeks - 1) * 7) * DAY_MS
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => new Date(start + (w * 7 + d) * DAY_MS)))
}

/** 世話ごとの回数（#100）。世話を選ぶようになる前の記録（空）は数えない */
export function careCounts(cares: string[]): { food: number; play: number; train: number; total: number } {
  const c = { food: 0, play: 0, train: 0, total: 0 }
  for (const v of cares) {
    if (v === 'food' || v === 'play' || v === 'train') { c[v]++; c.total++ }
  }
  return c
}

export type Period = 'today' | 'week' | 'month' | 'all'

/**
 * きろくの期間の始まり（日本時間で、その日の0時。#344）。
 * 「今週」は月曜はじまり（#253）。12週間の記録マスと曜日別のグラフが月曜はじまりなので、
 * マスの今週の列と回数が合うようにしている（前は「今日を含む直近7日間」だった）
 */
export function periodStart(p: Period, now: Date = new Date()): Date {
  const t = jstParts(now)
  if (p === 'today') return jstMidnightOf(t.year, t.month, t.date)
  if (p === 'week') return jstMidnightOf(t.year, t.month, t.date - (t.day + 6) % 7) // 月曜=0
  if (p === 'month') return jstMidnightOf(t.year, t.month, 1)
  return new Date(0)
}
