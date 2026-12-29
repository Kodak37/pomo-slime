// ログタブの集計。画面から切り離してテストできるようにしている（src/lib/logStats.test.ts）

/** その端末の日付で日を区別するキー（時刻は無視） */
export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`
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

/** 何日続けているか。今日まだしていなくても、昨日まで続いていれば数える（今日の途中で0にしないため） */
export function streakDays(completedAt: string[], today: Date = new Date()): number {
  const days = new Set(completedAt.map(t => dayKey(new Date(t))))
  let count = 0
  for (let i = 0; i < 365; i++) {
    const d = new Date(today)
    d.setDate(d.getDate() - i)
    if (days.has(dayKey(d))) count++
    else if (i > 0) break
  }
  return count
}

/** 記録マスの各列（週）の日付。月曜はじまりで、最後の列が今週 */
export function heatmapWeeks(today: Date, weeks: number): Date[][] {
  const base = new Date(today)
  base.setHours(0, 0, 0, 0)
  const mondayOffset = (base.getDay() + 6) % 7 // 月曜=0
  const start = new Date(base)
  start.setDate(base.getDate() - mondayOffset - (weeks - 1) * 7)
  return Array.from({ length: weeks }, (_, w) =>
    Array.from({ length: 7 }, (_, d) => {
      const day = new Date(start)
      day.setDate(start.getDate() + w * 7 + d)
      return day
    }))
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
 * きろくの期間の始まり（その端末の時刻で、その日の0時）。
 * 「今週」は月曜はじまり（#253）。12週間の記録マスと曜日別のグラフが月曜はじまりなので、
 * マスの今週の列と回数が合うようにしている（前は「今日を含む直近7日間」だった）
 */
export function periodStart(p: Period, now: Date = new Date()): Date {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  if (p === 'today') return d
  if (p === 'week') { d.setDate(d.getDate() - (d.getDay() + 6) % 7); return d } // 月曜=0
  if (p === 'month') return new Date(now.getFullYear(), now.getMonth(), 1)
  return new Date(0)
}
