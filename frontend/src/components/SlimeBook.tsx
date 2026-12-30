import { useState } from 'react'
import { FORM_BOOK, formArt } from '../art/slimeArt'
import { mergeSeen, seenForms } from '../lib/formBook'
import { cheekColorFilter, slimeColorFilter, starColorFilter } from '../lib/slimeColor'
import { SlimeFigure } from './SlimeFigure'
import { PixelArt } from '../art/PixelArt'
import { GUESTS, GUEST_MINUTES } from '../art/guests'
import { useDialog } from '../lib/useDialog'

// イラスト帳（#87）: これまでに見たスライムの姿を集める。まだ見ていない姿は影だけ見せ、どうするとなるかのヒントを出す。
// 「次はこの姿を見てみたい」が、世話（＝集中）を選ぶ理由になる

// まだ見ていない姿は影だけ。星も同じ影にする（星だけ色つきで浮かないように）
const SILHOUETTE = 'brightness(0) opacity(0.45)'

export function SlimeBook({ bodyColor, starColor = '', serverSeen, serverGuests = [], onClose }: { bodyColor?: string; starColor?: string; serverSeen?: readonly string[]; serverGuests?: readonly string[]; onClose: () => void }) {
  const [seen] = useState(() => mergeSeen(serverSeen, seenForms()))
  // 開いたら窓の中にフォーカス・Tab は窓の中で回る・Escape で閉じる・閉じたら開いたボタンに戻る（#230）
  const dialogRef = useDialog(onClose)
  const filter = slimeColorFilter(bodyColor || '#4ade80')
  const count = FORM_BOOK.filter(f => seen.has(f.form)).length
  return (
    <div ref={dialogRef} tabIndex={-1} className="wd" role="dialog" aria-modal="true" aria-label="スライムずかん">
      <div className="wd-head">
        <div className="book-title">スライムずかん <span className="book-count">{count} / {FORM_BOOK.length}</span></div>
        <button onClick={onClose} className="pixel-btn btn-ghost wd-close">✕ とじる</button>
      </div>
      {/* 一覧はスクロールするので、キーボードでも入って矢印キーで動かせるようにする（#283） */}
      <div className="book-grid" tabIndex={0} role="region" aria-label="ずかんの一覧">
        {FORM_BOOK.map(f => {
          const known = seen.has(f.form)
          const art = formArt(f.form, true)
          return (
            <div key={f.form} className={`pixel-box book-card${known ? '' : ' is-unknown'}`}>
              <SlimeFigure art={art} size={72} filter={known ? filter : SILHOUETTE} starFilter={known ? starColorFilter(starColor) : SILHOUETTE} cheekFilter={known ? cheekColorFilter(starColor) : SILHOUETTE} />
              <div className="book-name">{known ? f.name : '？？？'}</div>
              <div className="book-how">{f.how}</div>
            </div>
          )
        })}
        {/* おきゃくさん（#136）: その日に3回集中すると来る。会ったものだけ姿と名前が見える */}
        <div className="book-title book-section">おきゃくさん <span className="book-count">{GUESTS.filter(g => serverGuests.includes(g.id)).length} / {GUESTS.length}</span></div>
        {GUESTS.map(g => {
          const met = serverGuests.includes(g.id)
          return (
            <div key={g.id} className={`pixel-box book-card${met ? '' : ' is-unknown'}`} data-testid="book-guest">
              <PixelArt art={g.art} className="book-guest-art" style={met ? undefined : { filter: SILHOUETTE }} />
              <div className="book-name">{met ? g.name : '？？？'}</div>
              <div className="book-how">{met ? `「${g.line}」` : `1日に合わせて${GUEST_MINUTES}分 集中した日に 来るかも`}</div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
