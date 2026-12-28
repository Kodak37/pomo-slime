// 端末の「視差効果を減らす／動きを減らす」設定（prefers-reduced-motion: reduce）を読む（#215）。
// 動きで酔いやすい人・気が散る人のための設定なので、これが入っているときはスライムを歩かせない。
// 設定は開いたまま変えられるので、変わったら知らせる

const QUERY = '(prefers-reduced-motion: reduce)'

type MediaQueryLike = {
  readonly matches: boolean
  addEventListener(type: 'change', fn: () => void): void
  removeEventListener(type: 'change', fn: () => void): void
}
type MatchMedia = (query: string) => MediaQueryLike

function defaultMatchMedia(): MatchMedia | null {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? q => window.matchMedia(q)
    : null
}

/** 動きを減らす設定が入っているか。読めない環境では false（いつもどおり動く） */
export function prefersReducedMotion(mm: MatchMedia | null = defaultMatchMedia()): boolean {
  return mm ? mm(QUERY).matches : false
}

/** 設定が変わるたびに onChange を呼ぶ。止める関数を返す */
export function watchReducedMotion(onChange: (reduce: boolean) => void, mm: MatchMedia | null = defaultMatchMedia()): () => void {
  if (!mm) return () => {}
  const mq = mm(QUERY)
  const fn = () => onChange(mq.matches)
  mq.addEventListener('change', fn)
  return () => mq.removeEventListener('change', fn)
}
