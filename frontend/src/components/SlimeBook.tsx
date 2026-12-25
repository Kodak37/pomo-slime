import { useEffect, useState } from 'react'
import { FORM_BOOK, formArt, originalArt } from '../art/slimeArt'
import { mergeSeen, seenForms } from '../lib/formBook'
import { cheekColorFilter, slimeColorFilter, starColorFilter } from '../lib/slimeColor'
import { SlimeFigure } from './SlimeFigure'

// イラスト帳（#87）: これまでに見たスライムの姿を集める。まだ見ていない姿は影だけ見せ、どうするとなるかのヒントを出す。
// 「次はこの姿を見てみたい」が、世話（＝集中）を選ぶ理由になる

// まだ見ていない姿は影だけ。星も同じ影にする（星だけ色つきで浮かないように）
const SILHOUETTE = 'brightness(0) opacity(0.45)'

export function SlimeBook({ bodyColor, starColor = '', serverSeen, onClose }: { bodyColor?: string; starColor?: string; serverSeen?: readonly string[]; onClose: () => void }) {
  const [seen] = useState(() => mergeSeen(serverSeen, seenForms()))
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const filter = slimeColorFilter(bodyColor || '#4ade80')
  const count = FORM_BOOK.filter(f => seen.has(f.form)).length
  return (
    <div className="wd" role="dialog" aria-modal="true" aria-label="スライムずかん">
      <div className="wd-head">
        <div className="book-title">スライムずかん <span className="book-count">{count} / {FORM_BOOK.length}</span></div>
        <button onClick={onClose} className="pixel-btn btn-ghost wd-close">✕ とじる</button>
      </div>
      <div className="book-grid">
        {FORM_BOOK.map(f => {
          const known = seen.has(f.form)
          const art = f.form === 'happy' ? originalArt('move') : formArt(f.form)
          return (
            <div key={f.form} className={`pixel-box book-card${known ? '' : ' is-unknown'}`}>
              <SlimeFigure art={art} size={72} filter={known ? filter : SILHOUETTE} starFilter={known ? starColorFilter(starColor) : SILHOUETTE} cheekFilter={known ? cheekColorFilter(starColor) : SILHOUETTE} />
              <div className="book-name">{known ? f.name : '？？？'}</div>
              <div className="book-how">{f.how}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
