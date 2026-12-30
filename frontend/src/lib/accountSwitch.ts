// 同じブラウザで別のアカウントに入ったとき、前の人の値を残さない（#340）。
// 以前は、この端末に覚えた値（タイマーの続き・ずかん・前に見た育ち・サーバーへ記録した開始時刻）に人の区別がなく、
// 家族などで1台を使うと、前の人のタイマーが続きから動いたり、前の人の姿がずかんに並んだりしていた。
//
// ログアウトのたびに消す形にはしない。ログインの更新に失敗して期限が切れたときも SIGNED_OUT になるので、
// 集中している途中の人がもう一度入ったとき、自分のタイマーまで消えてしまうため。
// 代わりに「最後にこの端末で入った人」を覚えておき、ちがう人が入ったときだけ消す。
//
// 消すのはアプリの値だけ。ログインそのもの（Supabase の sb-…-auth-token）には触らない。
// 音・1日の目標・初めての案内を見たかは、端末の設定として残す。
import { localStore } from './storage'

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>

/** この端末で最後にログインした人の id */
export const OWNER_KEY = 'pomo-slime:owner'

/** 人ごとの値。ちがう人が入ったら消す */
export const PER_ACCOUNT_KEYS = [
  'pomo-slime:timer',
  'pomo-slime:seen-forms',
  'pomo-slime:last-growth',
  'pomo-slime:server-start',
] as const

/**
 * userId の人がログインした。前に入った人とちがえば、人ごとの値を消して true を返す。
 * まだ誰も覚えていない（この仕組みを入れる前から使っている）ときは、今の値をその人のものとして残す
 */
export function switchOwner(userId: string, storage: Store = localStore): boolean {
  if (!userId) return false
  const prev = storage.getItem(OWNER_KEY)
  if (prev === userId) return false
  storage.setItem(OWNER_KEY, userId)
  if (prev === null) return false
  for (const k of PER_ACCOUNT_KEYS) storage.removeItem(k)
  return true
}
