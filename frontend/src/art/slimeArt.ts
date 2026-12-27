import { FORM_GIF_SIZE, FORM_HEAD } from './slimeForms'
import type { Form } from '../lib/care'

// スライムの絵の選び方（#87）。状態ごとの絵は scripts/gen_slime_forms.py が元の GIF を変形して作る。
// 以前は状態を透明度・灰色化のフィルターだけで表していた（Kodak の指摘で、絵そのものを変えるようにした）

export interface SlimeArt {
  /** 1枚絵（public/slime/sprites/{sprite}.png）の名前。コマの切り替えは SlimeFigure が行う（#97） */
  sprite: string
  /** 絵の縦横比（幅÷高さ） */
  aspect: number
  /** 頭のてっぺん（高さに対する割合）と、頭の中心（幅に対する割合）。帽子をのせる位置 */
  headTop: number
  headCenterX: number
}

// 元の GIF（128×128）: 頭のてっぺんは上から23ドット、頭の中心は左から66ドット
const ORIGINAL = { aspect: 1, headTop: 23 / 128, headCenterX: 66 / 128 }

export function originalArt(name: 'idle' | 'jump' | 'move'): SlimeArt {
  return { sprite: name, ...ORIGINAL }
}

// 描いてある姿の絵（public/slime/sprites/form-*.png）
// 育ちの姿（#139）は、scripts/gen_slime_forms.py が姿ごとに描き起こしている（#140）
type DrawnForm = Form | 'normal' | 'fit'

const ART_OF: Record<Form, DrawnForm | 'move'> = {
  melted: 'melted', hungry: 'hungry', sulky: 'sulky',
  nonbiri: 'nonbiri', round: 'round', king: 'king',
  muscle: 'muscle', gorigori: 'gorigori',
  chubby: 'chubby', dossiri: 'dossiri',
  bouncy: 'bouncy', kirakira: 'kirakira',
}

export function drawnArt(form: DrawnForm): SlimeArt {
  const head = FORM_HEAD[form] ?? FORM_HEAD.normal
  return { sprite: `form-${form}`, aspect: FORM_GIF_SIZE.w / FORM_GIF_SIZE.h, ...head }
}

/** 姿の絵（止まっているとき） */
export function formArt(form: Form, moving = false): SlimeArt {
  const a = ART_OF[form] ?? 'normal'
  if (a === 'move') return originalArt(moving ? 'move' : 'jump')
  return drawnArt(a)
}

/**
 * 今の姿と、動いているかから、使う絵を決める。
 * 世話・話しかけたときの反応でも絵は今の姿のまま（跳ねる動きは SlimeRoom の .slime-react で足す）。
 * 以前は反応中だけ元のスライムのジャンプの絵にしていて、ムキムキなど育ちの姿でも3.5秒だけ元の見た目に戻っていた（Kodak の指摘）
 */
export function slimeArtFor(form: Form, moving: boolean): SlimeArt {
  return formArt(form, moving)
}

// ずかん（#87・#139）に並べる姿。説明は「どうするとこの姿になるか」のヒント。
// 育ちの姿は直近7日間の世話で決まる（今日の1回が一番重く、古い日ほど軽い）
export const FORM_BOOK: { form: Form; name: string; how: string }[] = [
  { form: 'nonbiri',  name: 'のんびり',         how: 'さいしょの姿。集中が少ない週はここに戻る' },
  { form: 'muscle',   name: 'ムキムキ',         how: 'この1週間、トレーニングを多めにすると' },
  { form: 'chubby',   name: 'ぽっちゃり',       how: 'この1週間、ごはんを多めにすると' },
  { form: 'bouncy',   name: 'ぴょんぴょん',     how: 'この1週間、あそぶを多めにすると' },
  { form: 'round',    name: 'まんまる',         how: 'この1週間、3つの世話をバランスよくすると' },
  { form: 'gorigori', name: 'ゴリゴリ',         how: 'ムキムキのまま、毎日たくさん集中すると' },
  { form: 'dossiri',  name: 'どっしり',         how: 'ぽっちゃりのまま、毎日たくさん集中すると' },
  { form: 'kirakira', name: 'きらきら',         how: 'ぴょんぴょんのまま、毎日たくさん集中すると' },
  { form: 'king',     name: 'まんまるキング',   how: 'まんまるのまま、毎日たくさん集中すると' },
  { form: 'sulky',    name: 'しょんぼり',       how: 'しばらくあそんでもらえないと' },
  { form: 'hungry',   name: 'はらぺこ',         how: 'おなかがすいてくると' },
  { form: 'melted',   name: 'とけちゃった',     how: 'おなかがからっぽになると。世話をすれば戻る' },
]
