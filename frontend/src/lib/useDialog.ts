import { useEffect, useRef } from 'react'

// 画面にかぶさる窓（ずかん・きせかえとへや・使い方）のキーボード操作（#230）。
// 以前は role="dialog" aria-modal="true" を付けているのに、開いてもフォーカスが後ろの画面に残り、
// Tab で隠れたタイマーや部屋のボタンに進んでいた。閉じたあとはページの先頭に戻っていた。
// このフックを窓のいちばん外の要素に付けると、次の4つが効く:
//   - 開いたとき、窓の中の最初のボタン（data-autofocus があればそれ、ボタンがなければ窓そのもの）にフォーカスを移す
//     （ボタンを押さずに自動で開いたときは窓そのもの）
//   - Tab / Shift+Tab を窓の中で回す
//   - Escape で閉じる（onClose を渡したとき）
//   - 閉じたら、開く前にフォーカスがあった要素に戻す
// 窓そのものにフォーカスできるよう、付ける要素には tabIndex={-1} も付ける。

/** フォーカスできる要素 */
export const FOCUSABLE = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled])', 'select:not([disabled])',
  'textarea:not([disabled])', '[tabindex]:not([tabindex="-1"])',
].join(',')

/**
 * Tab を押したとき、窓の中で次にフォーカスする要素の番号。null ならブラウザにまかせる（窓の中で次へ進むだけのとき）。
 * count: 窓の中のフォーカスできる要素の数（1以上）、current: いまのフォーカスの番号（窓の外なら -1）
 */
export function trapIndex(count: number, current: number, shift: boolean): number | null {
  if (count <= 0) return null
  if (current < 0 || current >= count) return shift ? count - 1 : 0
  if (shift && current === 0) return count - 1
  if (!shift && current === count - 1) return 0
  return null
}

/** 窓の中の、いま見えていてフォーカスできる要素 */
function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => el.getClientRects().length > 0)
}

export function useDialog<T extends HTMLElement = HTMLDivElement>(onClose?: () => void) {
  const ref = useRef<T>(null)
  // onClose は描画のたびに新しい関数になることがあるので、最新のものだけを持っておく（開き直さないため）
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose })

  useEffect(() => {
    const root = ref.current
    if (!root) return
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // ボタンを押して開いたときは、窓の中のボタンへ。開いた直後に自動で出たとき（初めての案内など、フォーカスがページ全体）は、
    // 窓そのものへ移す。ボタンへ移すと、まだ何も操作していないのにフォーカスの枠が出てしまうため（Tab を押せば最初のボタンに進む）
    const byUser = !!opener && opener !== document.body && !root.contains(opener)
    const first = byUser ? (root.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(root)[0] ?? root) : root
    first.focus({ preventScroll: true })

    function onKey(e: KeyboardEvent) {
      if (!root) return
      if (e.key === 'Escape') {
        if (closeRef.current) { e.preventDefault(); closeRef.current() }
        return
      }
      // 窓そのものにフォーカスがあるときの Space は、後ろのタイマー（window で Space を聞いている）に届かないようにする
      if (e.code === 'Space' && e.target === root) { e.preventDefault(); e.stopPropagation(); return }
      if (e.key !== 'Tab') return
      const list = focusables(root)
      if (list.length === 0) { e.preventDefault(); root.focus({ preventScroll: true }); return }
      const next = trapIndex(list.length, list.indexOf(document.activeElement as HTMLElement), e.shiftKey)
      if (next !== null) { e.preventDefault(); list[next].focus() }
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      // 開いたボタンがまだ画面にあれば、そこへ戻す（キーボードで続きの操作ができるように）
      if (byUser && opener.isConnected) opener.focus({ preventScroll: true })
      else if (document.activeElement instanceof HTMLElement && root.contains(document.activeElement)) document.activeElement.blur()
    }
  }, [])

  return ref
}
