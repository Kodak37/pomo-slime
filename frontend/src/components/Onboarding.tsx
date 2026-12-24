import { useState } from 'react'
import { Icon } from '../art/Icon'
import type { IconName } from '../art/icons'

// 初めての人向けの案内（#69）。アプリの流れと「サボると弱る」を、最初に3枚で伝える。
// 設定タブの「使い方をもう一度見る」からも開ける
const PAGES: { icon: IconName; title: string; body: string; slime: 'jump' | 'idle' | 'dying' }[] = [
  { icon: 'timer', title: '25分、集中する', body: 'タイマーを回して最後まで集中すると、コインがもらえます。休憩のあとすぐ次を始めると、連続ボーナスもつきます。', slime: 'jump' },
  { icon: 'bowl',  title: 'ごはんをあげる', body: '休憩のあいだに、コインでスライムにごはんをあげましょう。おなかがいっぱいだと、元気に部屋を動きまわります。', slime: 'idle' },
  { icon: 'sleep', title: 'サボると、弱る',  body: 'おなかは、アプリを閉じている間も少しずつ減ります。何日も集中しないでいると、スライムは弱ってしまいます。', slime: 'dying' },
]

export function Onboarding({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0)
  const page = PAGES[i]
  const last = i === PAGES.length - 1
  return (
    <div className="mg-overlay" role="dialog" aria-modal="true" aria-label="ポモスライムの使い方">
      <div className="pixel-box onb-box">
        <div className="onb-step">{i + 1} / {PAGES.length}</div>
        <img src={page.slime === 'jump' ? '/slime/jump.gif' : '/slime/idle.gif'} alt=""
          className={`onb-slime${page.slime === 'dying' ? ' is-dying' : ''}`} />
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
