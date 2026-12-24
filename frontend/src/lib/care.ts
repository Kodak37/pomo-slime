import type { IconName } from '../art/icons'

// 世話（docs/VISION.md「タイマー1回＝世話1回」）。サーバーの backend/model/care.go と揃える
export type Care = 'food' | 'play' | 'train'

export const CARES: { id: Care; label: string; icon: IconName; effect: string }[] = [
  { id: 'food',  label: 'ごはん',       icon: 'bowl',     effect: 'おなかが増える' },
  { id: 'play',  label: 'あそぶ',       icon: 'ball',     effect: 'ごきげんになる' },
  { id: 'train', label: 'トレーニング', icon: 'dumbbell', effect: '体がひきしまる' },
]

export type Form = 'melted' | 'hungry' | 'sulky' | 'chubby' | 'fit' | 'happy' | 'normal'

// 今の姿ごとの、スライムのひとこと
export const FORM_LABEL: Record<Form, string> = {
  melted: 'とけちゃう…',
  hungry: 'おなかすいた…',
  sulky:  'つまんない…',
  chubby: 'まんぷく〜',
  fit:    'からだがかるい！',
  happy:  'たのしいな！',
  normal: 'ふつう〜',
}

export interface CareResult { care: Care; hunger: number; mood: number; weight: number }

/** 集中を終えた瞬間のひとこと。した世話と、何が変わったかを伝える */
export function careMessage(name: string, r: CareResult): string {
  switch (r.care) {
    case 'food':
      if (r.weight > 0) return `${name}はおなかいっぱい。ちょっと食べすぎたかも`
      return `${name}にごはんをあげた！おなか+${r.hunger}`
    case 'play':
      return `${name}といっぱいあそんだ！ごきげん+${r.mood}`
    case 'train':
      return r.weight < 0 ? `${name}とトレーニングした！体がひきしまった` : `${name}とトレーニングした！`
  }
}

// 休憩中に話しかけたときのひとこと（#112）。今の姿に合わせ、次の世話を選ぶ手がかりになるようにする。
// 責める言い方はしない（docs/VISION.md）
export const TALK_LINES: Record<Form, string[]> = {
  normal: ['きょうもいっしょにがんばろ', 'ぷるぷる〜', 'つぎはなにしよっか'],
  happy:  ['いっしょだとたのしいね！', 'きょうはいいひだね', 'つぎもあそぼうね'],
  chubby: ['ちょっとたべすぎたかも…', 'すこしうごきたいな', 'おなかぽよぽよ'],
  fit:    ['からだがかるい！', 'もっとがんばれそう', 'ごほうびのごはんもほしいな'],
  sulky:  ['あそんでほしいな…', 'かまってくれる？', 'いっしょにあそぼ'],
  hungry: ['おなかすいた…ごはんがいいな', 'ぐぅ〜', 'なにかたべたいな'],
  melted: ['とけちゃった…', 'ごはんたべたら、もどれるかも', 'きてくれてうれしい'],
}

/** n 回目に話しかけたときのひとこと。続けて話しかけても同じにならないよう、回数で順に変える */
export function talkLine(form: Form, n: number): string {
  const lines = TALK_LINES[form] ?? TALK_LINES.normal
  return lines[((n % lines.length) + lines.length) % lines.length]
}
