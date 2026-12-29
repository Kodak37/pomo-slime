import { useState } from 'react'
import { Icon } from '../art/Icon'
import type { IconName } from '../art/icons'
import { slimeColorFilter } from '../lib/slimeColor'
import { playSE } from '../lib/se'
import { useDialog } from '../lib/useDialog'

// はじめのスライムの色（デフォルトの着せ替えと同じ緑）
const BASE_FILTER = slimeColorFilter('#4ade80')

// 初めての人向けの案内（#69）。「世話を選んで集中する→世話ができる→放っておくと弱る」を、最初に3枚で伝える。
// 「サボったら弱る」は、知らなければ続ける理由にならないため（docs/VISION.md）。
// せっていの「使い方をもう一度見る」からも開ける
const PAGES: { icon: IconName; title: string; body: string; slime: 'jump' | 'move' | 'dying' }[] = [
  { icon: 'timer', title: '世話を選んで、集中する', body: 'ホームで今回の世話（ごはん・あそぶ・トレーニング）を選び、「はじめる」で集中します。集中しているあいだは、タイマーだけが出ます。', slime: 'jump' },
  { icon: 'bowl',  title: '最後まで集中すると、世話ができる', body: '選んだ世話をしてあげられます。ごはんばかりだとぽっちゃり、トレーニングでひきしまるなど、育ち方が変わります。休憩中は、なでることもできます。', slime: 'move' },
  { icon: 'sleep', title: '放っておくと、とけてしまう', body: 'おなかとごきげんは、アプリを閉じている間も少しずつ減ります（1日で半分）。とけてしまっても、世話をすればすぐ戻ります。', slime: 'dying' },
]

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0)
  const page = PAGES[i]
  const last = i === PAGES.length - 1
  // 開いたら窓の中にフォーカス・Tab は窓の中で回る・Escape で閉じる（「とばす」と同じ）・閉じたら元の場所に戻る（#230）
  const dialogRef = useDialog(onDone)
  return (
    <div ref={dialogRef} tabIndex={-1} className="onb-overlay" role="dialog" aria-modal="true" aria-label="ポモスライムの使い方">
      <div className="pixel-box onb-box">
        <div className="onb-step">{i + 1} / {PAGES.length}</div>
        <img src={page.slime === 'dying' ? '/slime/idle.gif' : `/slime/${page.slime}.gif`} alt=""
          className="onb-slime"
          style={{ filter: page.slime === 'dying' ? `${BASE_FILTER} grayscale(85%) brightness(0.5)` : BASE_FILTER }} />
        <h2 className="onb-title"><Icon name={page.icon} size="1.1em" />{page.title}</h2>
        <p className="onb-body">{page.body}</p>
        <div className="onb-actions">
          {!last && <button onClick={onDone} className="pixel-btn btn-ghost">とばす</button>}
          <button onClick={() => { playSE(last ? 'start' : 'tap'); if (last) onDone(); else setI(i + 1) }} className="pixel-btn timer-main">
            {last ? 'はじめる' : 'つぎへ'}
          </button>
        </div>
      </div>
    </div>
  )
}
