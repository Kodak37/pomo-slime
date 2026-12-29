import type { IconName } from '../art/icons'

// 世話（docs/VISION.md「タイマー1回＝世話1回」）。サーバーの backend/model/care.go と揃える
export type Care = 'food' | 'play' | 'train'

export const CARES: { id: Care; label: string; icon: IconName; effect: string }[] = [
  { id: 'food',  label: 'ごはん',       icon: 'bowl',     effect: 'おなかが増える' },
  { id: 'play',  label: 'あそぶ',       icon: 'ball',     effect: 'ごきげんになる' },
  { id: 'train', label: 'トレーニング', icon: 'dumbbell', effect: '体がひきしまる' },
]

// 育ちの姿（#139）。直近7日間の世話の量と内訳で決まる。サーバーの care.go の calcGrowth と揃える
export type Growth = 'nonbiri' | 'muscle' | 'chubby' | 'bouncy' | 'round' | 'gorigori' | 'dossiri' | 'kirakira' | 'king'
// おなか・ごきげんが空っぽに近いときの様子。育ちに関係なく出て、世話をすればすぐ戻る
export type Condition = 'melted' | 'hungry' | 'sulky'
export type Form = Condition | Growth

/** 集中中に出す「終わったら何をするか」（#147）。name はスライムの名前 */
export function carePromise(name: string, care: Care): string {
  switch (care) {
    case 'food':  return `おわったら ${name}に ごはんをあげる`
    case 'play':  return `おわったら ${name}と いっしょにあそぶ`
    case 'train': return `おわったら ${name}と トレーニング`
  }
}

/** 育ちの段階（0=のんびり、1=1段目、2=2段目）。上がった・戻ったを知らせるのに使う */
export function growthStage(g: Growth): 0 | 1 | 2 {
  if (g === 'nonbiri') return 0
  return g === 'gorigori' || g === 'dossiri' || g === 'kirakira' || g === 'king' ? 2 : 1
}

/** 集中の量は「分」で数える。25分で1回分（#265、care.go の focusUnitMin と同じ） */
export const FOCUS_UNIT_MIN = 25

// 直近7日間を古い日ほど軽く数えた点数（1分あたり 今日=7点…6日前=1点）の境目。care.go と同じ
export const GROWTH_STAGE1 = 21 * FOCUS_UNIT_MIN
export const GROWTH_STAGE2 = 70 * FOCUS_UNIT_MIN

/** 重みつきの世話の点数から、育ちの姿を決める（care.go の calcGrowth と同じ式） */
export function calcGrowth(food: number, play: number, train: number): Growth {
  const total = food + play + train
  if (total < GROWTH_STAGE1) return 'nonbiri'
  let kind: 'muscle' | 'chubby' | 'bouncy' | 'round' = 'round'
  if (train * 2 >= total && train > food && train > play) kind = 'muscle'
  else if (food * 2 >= total && food > train && food > play) kind = 'chubby'
  else if (play * 2 >= total && play > food && play > train) kind = 'bouncy'
  if (total < GROWTH_STAGE2) return kind
  return ({ muscle: 'gorigori', chubby: 'dossiri', bouncy: 'kirakira', round: 'king' } as const)[kind]
}

// 今の姿ごとの、スライムのひとこと
export const FORM_LABEL: Record<Form, string> = {
  melted:   'とけちゃう…',
  hungry:   'おなかすいた…',
  sulky:    'つまんない…',
  nonbiri:  'のんびり〜',
  muscle:   'ちからがわいてくる！',
  chubby:   'まんぷく〜',
  bouncy:   'たのしいな！',
  round:    'いいかんじ〜',
  gorigori: 'まだまだいける！',
  dossiri:  'どっしり〜',
  kirakira: 'きらきら〜！',
  king:     'えっへん',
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
  nonbiri:  ['きょうもいっしょにがんばろ', 'ぷるぷる〜', 'つぎはなにしよっか'],
  muscle:   ['からだがかるい！', 'もっときたえたいな', 'ごほうびのごはんもほしいな'],
  chubby:   ['ちょっとたべすぎたかも…', 'すこしうごきたいな', 'おなかぽよぽよ'],
  bouncy:   ['いっしょだとたのしいね！', 'つぎもあそぼうね', 'ぴょんぴょん！'],
  round:    ['いろいろできてうれしい', 'きょうはなにする？', 'ちょうどいいかんじ'],
  gorigori: ['きたえたぶん、ちからがつくね', 'まだまだいけるよ！', 'たまにはやすもうね'],
  dossiri:  ['おなかいっぱいでしあわせ', 'たまにはうごこうかな', 'どっしり〜'],
  kirakira: ['まいにちたのしい！', 'いっしょにいるときらきらする', 'あそぼあそぼ！'],
  king:     ['ぜんぶじょうずにできたね', 'このちょうしでいこう', 'えっへん'],
  sulky:    ['あそんでほしいな…', 'かまってくれる？', 'いっしょにあそぼ'],
  hungry:   ['おなかすいた…ごはんがいいな', 'ぐぅ〜', 'なにかたべたいな'],
  melted:   ['とけちゃった…', 'ごはんたべたら、もどれるかも', 'きてくれてうれしい'],
}

/** n 回目に話しかけたときのひとこと。続けて話しかけても同じにならないよう、回数で順に変える */
export function talkLine(form: Form, n: number): string {
  const lines = TALK_LINES[form] ?? TALK_LINES.nonbiri
  return lines[((n % lines.length) + lines.length) % lines.length]
}

// 育ちの姿の名前（ずかんと同じ）。art/slimeArt.ts の FORM_BOOK と揃える
export const GROWTH_NAME: Record<Growth, string> = {
  nonbiri: 'のんびり', muscle: 'ムキムキ', chubby: 'ぽっちゃり', bouncy: 'ぴょんぴょん', round: 'まんまる',
  gorigori: 'ゴリゴリ', dossiri: 'どっしり', kirakira: 'きらきら', king: 'まんまるキング',
}

type CareNums = Record<Care, number>

/**
 * 部屋に出す「次に起きること」の1行（#137）。
 * - 今日まだ集中していなくて、明日には手前の姿に戻りそうなら、責めずにそう知らせる
 * - そうでなければ、選んでいる世話をあと何分すると姿が変わるか（変わる先が分かれ道になる）
 * week は重みつきの点数（1分あたり 今日=7点…6日前=1点）、min は重みなしの分。明日の点数は week − min になる。
 * 「あと何回」だと5分と60分が同じ1回に見えるので、分で出す（#265）
 */
export function growthHint(week: CareNums, min: CareNums, care: Care, doneToday: number): string {
  const cur = calcGrowth(week.food, week.play, week.train)
  if (doneToday === 0) {
    const tomorrow = calcGrowth(week.food - min.food, week.play - min.play, week.train - min.train)
    if (growthStage(tomorrow) < growthStage(cur)) {
      return `最近は集中が少なめ。このままだと明日は「${GROWTH_NAME[tomorrow]}」にもどるかも`
    }
  }
  const label = CARES.find(c => c.id === care)?.label ?? ''
  // タイマーは5分きざみなので、5分ずつ足して見る（12回分＝300分まで）
  for (let m = 5; m <= 12 * FOCUS_UNIT_MIN; m += 5) {
    const w = { ...week, [care]: week[care] + 7 * m }
    const g = calcGrowth(w.food, w.play, w.train)
    if (g !== cur) return `${label}であと${m}分 →「${GROWTH_NAME[g]}」`
  }
  return `「${GROWTH_NAME[cur]}」をキープ中`
}

/** 休憩中に触れ合える時間（分）。サーバーの petWindowMin と同じ */
export const PET_WINDOW_MIN = 10

/** 触れ合える時間が終わる時刻（ミリ秒）。まだ集中していなければ 0（#176） */
export function petOpenUntil(lastDoneAt: string | null | undefined): number {
  if (!lastDoneAt) return 0
  const t = new Date(lastDoneAt).getTime()
  return Number.isNaN(t) ? 0 : t + PET_WINDOW_MIN * 60_000
}
