// 集中した分（25分で1回分）で増えていくもの。at は回分。サーバー（backend/model/unlocks.go）と同じ表。片方だけ変えると src/sharedRules.test.ts が落とす。
// 本当に解放されているかはサーバーが決める（GET /api/slime の unlocks）。こちらは「あと何分で何が増えるか」の一覧表示と、デモ用。

export type UnlockKind = 'furniture' | 'outfit' | 'theme'
export interface UnlockRule { at: number; kind: UnlockKind; id?: number; key?: string; name: string }
export interface Unlocks {
  furniture: number[]
  outfits: number[]
  themes: string[]
  next: { at: number; kind: UnlockKind; name: string } | null
}

export const UNLOCK_RULES: UnlockRule[] = [
  { at: 1,  kind: 'furniture', id: 6, name: '観葉植物' },
  { at: 3,  kind: 'furniture', id: 4, name: 'ラグ' },
  { at: 6,  kind: 'furniture', id: 1, name: '木の机' },
  { at: 10, kind: 'furniture', id: 5, name: 'スタンドライト' },
  { at: 20, kind: 'furniture', id: 2, name: '本棚' },
  { at: 35, kind: 'furniture', id: 3, name: 'カーテン付きの窓' },
  { at: 50, kind: 'furniture', id: 7, name: 'ぬいぐるみ' },
  { at: 0,  kind: 'outfit', id: 1, name: 'デフォルト' },
  { at: 4,  kind: 'outfit', id: 2, name: 'ブルーベリー' },
  { at: 8,  kind: 'outfit', id: 3, name: 'サンゴ' },
  { at: 10, kind: 'outfit', id: 8, name: 'リボン' },
  { at: 15, kind: 'outfit', id: 4, name: 'ラベンダー' },
  { at: 20, kind: 'outfit', id: 9, name: 'ふたば' },
  { at: 25, kind: 'outfit', id: 5, name: 'おうじさま' },
  { at: 40, kind: 'outfit', id: 6, name: 'サンタ' },
  { at: 55, kind: 'outfit', id: 10, name: 'ねこみみ' },
  { at: 70, kind: 'outfit', id: 7, name: 'うちゅうじん' },
  { at: 0,   kind: 'theme', key: 'warm',   name: '暖かい部屋' },
  { at: 12,  kind: 'theme', key: 'forest', name: '夜の森' },
  { at: 30,  kind: 'theme', key: 'ocean',  name: '海辺' },
  { at: 60,  kind: 'theme', key: 'sakura', name: '桜の部屋' },
  { at: 100, kind: 'theme', key: 'night',  name: '宇宙' },
]

export function unlocksFor(count: number): Unlocks {
  const u: Unlocks = { furniture: [], outfits: [], themes: [], next: null }
  for (const r of UNLOCK_RULES) {
    if (count >= r.at) {
      if (r.kind === 'furniture') u.furniture.push(r.id!)
      if (r.kind === 'outfit') u.outfits.push(r.id!)
      if (r.kind === 'theme') u.themes.push(r.key!)
    } else if (!u.next || r.at < u.next.at) {
      u.next = { at: r.at, kind: r.kind, name: r.name }
    }
  }
  return u
}

/** 解放に必要な回分（着せ替え・テーマの一覧で「あと○分」を出すため） */
export function unlockAt(kind: UnlockKind, idOrKey: number | string): number {
  return UNLOCK_RULES.find(r => r.kind === kind && (r.id === idOrKey || r.key === idOrKey))?.at ?? 0
}
