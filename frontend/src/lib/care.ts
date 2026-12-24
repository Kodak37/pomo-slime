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
