import { useState } from 'react'
import { Icon } from '../art/Icon'
import type { IconName } from '../art/icons'
import { slimeColorFilter } from '../lib/slimeColor'

// はじめのスライムの色（デフォルトの着せ替えと同じ緑）
const BASE_FILTER = slimeColorFilter('#4ade80')

// 初めての人向けの案内（#69）。「集中する→スライムが元気になる→サボると弱る」を、最初に3枚で伝える。
// 「サボったら弱る」は、知らなければ続ける理由にならないため（docs/VISION.md）。
// せっていの「使い方をもう一度見る」からも開ける
const PAGES: { icon: IconName; title: string; body: string; slime: 'jump' | 'move' | 'dying' }[] = [
  { icon: 'timer', title: '「はじめる」で集中する', body: 'ホームの「はじめる」を押して、決めた時間だけ集中します。集中しているあいだは、タイマーだけが出ます。', slime: 'jump' },
  { icon: 'slime', title: '集中すると、元気になる', body: '最後まで集中すると、集中した分だけスライムが元気になります。回数が増えると部屋に家具が増え、きせかえや部屋のテーマも選べるようになります。', slime: 'move' },
  { icon: 'sleep', title: 'サボると、弱る', body: '元気は、アプリを閉じている間も少しずつ減ります（1日で半分）。1日に2回集中すれば、元気なままでいられます。', slime: 'dying' },
]

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0)
  const page = PAGES[i]
  const last = i === PAGES.length - 1
  return (
    <div className="onb-overlay" role="dialog" aria-modal="true" aria-label="ポモスライムの使い方">
      <div className="pixel-box onb-box">
        <div className="onb-step">{i + 1} / {PAGES.length}</div>
        <img src={page.slime === 'dying' ? '/slime/idle.gif' : `/slime/${page.slime}.gif`} alt=""
          className="onb-slime"
          style={{ filter: page.slime === 'dying' ? `${BASE_FILTER} grayscale(85%) brightness(0.5)` : BASE_FILTER }} />
        <h2 className="onb-title"><Icon name={page.icon} size="1.1em" />{page.title}</h2>
        <p className="onb-body">{page.body}</p>
        <div className="onb-actions">
          {!last && <button onClick={onDone} className="pixel-btn btn-ghost">とばす</button>}
          <button onClick={() => (last ? onDone() : setI(i + 1))} className="pixel-btn timer-main">
            {last ? 'はじめる' : 'つぎへ'}
          </button>
        </div>
      </div>
    </div>
  )
}
