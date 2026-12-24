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

export function formArt(form: Exclude<Form, 'happy'>): SlimeArt {
  const head = FORM_HEAD[form] ?? FORM_HEAD.normal
  return { sprite: `form-${form}`, aspect: FORM_GIF_SIZE.w / FORM_GIF_SIZE.h, ...head }
}

/** 今の姿と、動いているか・反応しているかから、使う絵を決める */
export function slimeArtFor(form: Form, moving: boolean, reacting: boolean): SlimeArt {
  if (reacting) return originalArt('jump')
  if (form === 'happy') return originalArt(moving ? 'move' : 'jump')
  return formArt(form)
}

// イラスト帳（#87）に並べる姿。説明は「どうするとこの姿になるか」
export const FORM_BOOK: { form: Form; name: string; how: string }[] = [
  { form: 'normal', name: 'ふつう',         how: 'いつものスライム' },
  { form: 'happy',  name: 'ごきげん',       how: 'おなかもごきげんも、たっぷりのとき' },
  { form: 'chubby', name: 'ぽっちゃり',     how: 'おなかいっぱいなのに、ごはんをあげつづけると' },
  { form: 'fit',    name: 'ひきしまった',   how: 'トレーニングをたくさんすると' },
  { form: 'sulky',  name: 'しょんぼり',     how: 'しばらくあそんでもらえないと' },
  { form: 'hungry', name: 'はらぺこ',       how: 'おなかがすいてくると' },
  { form: 'melted', name: 'とけちゃった',   how: 'おなかがからっぽになると。世話をすれば戻る' },
]
