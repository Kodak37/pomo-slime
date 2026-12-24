// ミニゲーム「スライムあわせ」のルール（#60）。画面から切り離してテストしている（mergeGame.test.ts）。
//
// 5×5のマスに、大きさ（レベル1〜6）のちがうスライムが並ぶ。
// 同じレベルでとなり合ったスライムの群れ（2匹以上）をタップすると、タップした1匹に合体してレベルが1上がる。
// 空いたところには上からスライムが落ちてきて、新しいスライムが補充される。15回タップしたら終わり。
// 大きいスライムを作るほど、たくさんまとめるほど点が高い

export const SIZE = 5
export const MAX_LEVEL = 6
export const TURNS = 15

export type Board = number[][] // [行][列]、0 は空き

export type Rng = () => number // 0以上1未満

/** 補充するスライムのレベル（1が多め、ときどき2・3） */
export function spawnLevel(rng: Rng): number {
  const r = rng()
  return r < 0.55 ? 1 : r < 0.85 ? 2 : 3
}

export function newBoard(rng: Rng): Board {
  let b: Board
  // 最初から1回もまとめられない盤面にならないよう、まとめられるまで作り直す
  do {
    b = Array.from({ length: SIZE }, () => Array.from({ length: SIZE }, () => spawnLevel(rng)))
  } while (!hasMove(b))
  return b
}

/** (r,c) と同じレベルでつながっている群れのマス一覧 */
export function group(b: Board, r: number, c: number): [number, number][] {
  const level = b[r]?.[c]
  if (!level) return []
  const seen = new Set<string>()
  const out: [number, number][] = []
  const stack: [number, number][] = [[r, c]]
  while (stack.length) {
    const [y, x] = stack.pop()!
    const key = `${y},${x}`
    if (seen.has(key) || b[y]?.[x] !== level) continue
    seen.add(key)
    out.push([y, x])
    stack.push([y + 1, x], [y - 1, x], [y, x + 1], [y, x - 1])
  }
  return out
}

export function hasMove(b: Board): boolean {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (b[r][c] && (b[r][c] === b[r]?.[c + 1] || b[r][c] === b[r + 1]?.[c])) return true
    }
  }
  return false
}

/** 群れの大きさとレベルから点数。大きいスライムを作るほど、たくさんまとめるほど高い */
export function points(newLevel: number, groupSize: number): number {
  return newLevel * groupSize
}

/**
 * (r,c) をタップしたあとの盤面と得点。まとめられない（1匹だけ）ときは null。
 * 最大レベルのスライムをさらに合体させると、そのスライムは消えてボーナスになる
 */
export function tap(b: Board, r: number, c: number, rng: Rng): { board: Board; gained: number } | null {
  const g = group(b, r, c)
  if (g.length < 2) return null
  const next = b.map(row => [...row])
  const level = b[r][c]
  g.forEach(([y, x]) => { next[y][x] = 0 })
  const newLevel = Math.min(MAX_LEVEL + 1, level + 1)
  let gained = points(newLevel, g.length)
  if (newLevel > MAX_LEVEL) gained *= 2 // 最大レベルどうしの合体はボーナスで消える
  else next[r][c] = newLevel

  // 列ごとに下へ詰め、上の空きを新しいスライムで埋める
  for (let x = 0; x < SIZE; x++) {
    const col = next.map(row => row[x]).filter(v => v !== 0)
    const filled = [...Array.from({ length: SIZE - col.length }, () => spawnLevel(rng)), ...col]
    for (let y = 0; y < SIZE; y++) next[y][x] = filled[y]
  }
  return { board: next, gained }
}

/** 決まった乱数を作る（テストや、同じ盤面の再現用） */
export function seededRng(seed: number): Rng {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}
