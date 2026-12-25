// 見た目の部位（#121）。以前は着せ替えを1つ選ぶと、からだの色と帽子がセットで決まっていた
// （おうかんを選ぶと必ず金色のからだ）。今は「からだの色」「頭の星の色」「あたま」を別々に選ぶ。
// id はサーバーの着せ替え（outfits）の id。解放の条件も着せ替えのものをそのまま使う

export interface Look {
  body: number
  /** 0 = もとのきいろ */
  star: number
  /** 0 = なし */
  hat: number
  bodyColor: string
  /** もとのきいろなら空 */
  starColor: string
  hatType: string
}

export interface ColorPart { id: number; name: string; color: string }
export interface HatPart { id: number; name: string; hatType: string }

export const COLOR_PARTS: ColorPart[] = [
  { id: 1, name: 'みどり',       color: '#4ade80' },
  { id: 2, name: 'ブルーベリー', color: '#60a5fa' },
  { id: 3, name: 'サンゴ',       color: '#fb7185' },
  { id: 4, name: 'ラベンダー',   color: '#c084fc' },
  { id: 5, name: 'きんいろ',     color: '#fbbf24' },
  { id: 6, name: 'あか',         color: '#ef4444' },
  { id: 7, name: 'ぎんいろ',     color: '#94a3b8' },
  { id: 8, name: 'ももいろ',     color: '#f9a8d4' },
  { id: 9, name: 'わかば',       color: '#a3e635' },
  { id: 10, name: 'オレンジ',    color: '#fb923c' },
]

/** 頭の星とほっぺの色（#130 でほっぺも同じ色に）。もとの色（星はきいろ・ほっぺはピンク、0）と、からだと同じ色の中から選ぶ */
export const STAR_PARTS: ColorPart[] = [{ id: 0, name: 'もとのいろ', color: '' }, ...COLOR_PARTS]

export const HAT_PARTS: HatPart[] = [
  { id: 0, name: 'なし',           hatType: 'none' },
  { id: 5, name: 'おうかん',       hatType: 'crown' },
  { id: 6, name: 'サンタのぼうし', hatType: 'santa' },
  { id: 7, name: 'ヘルメット',     hatType: 'helmet' },
  { id: 8, name: 'リボン',         hatType: 'ribbon' },
  { id: 9, name: 'ふたば',         hatType: 'leaf' },
  { id: 10, name: 'ねこみみ',      hatType: 'catears' },
]

export const DEFAULT_LOOK: Look = { body: 1, star: 0, hat: 0, bodyColor: '#4ade80', starColor: '', hatType: 'none' }

/** 部位の id から見た目を組み立てる（きせかえ画面のプレビュー用） */
export function lookOf(body: number, star: number, hat: number): Look {
  return {
    body, star, hat,
    bodyColor: COLOR_PARTS.find(c => c.id === body)?.color ?? DEFAULT_LOOK.bodyColor,
    starColor: COLOR_PARTS.find(c => c.id === star)?.color ?? '',
    hatType: HAT_PARTS.find(h => h.id === hat)?.hatType ?? 'none',
  }
}
