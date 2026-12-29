import { useState } from 'react'
import { Icon } from '../art/Icon'
import type { IconName } from '../art/icons'
import { formArt } from '../art/slimeArt'
import { PixelArt } from '../art/PixelArt'
import { GUESTS, GUEST_MINUTES } from '../art/guests'
import type { Form } from '../lib/care'
import { slimeColorFilter } from '../lib/slimeColor'
import { playSE } from '../lib/se'
import { useDialog } from '../lib/useDialog'
import { SlimeFigure } from './SlimeFigure'

// はじめのスライムの色（デフォルトの着せ替えと同じ緑）
const BASE_FILTER = slimeColorFilter('#4ade80')
// ずかんで、まだ見ていない姿の影（SlimeBook と同じ）
const SILHOUETTE = 'brightness(0) opacity(0.45)'

// 初めての人向けの案内（#69・#259）。いまの遊び方の流れ（README の「遊び方」と同じ順）を4枚で伝える:
// 世話を選んで集中 → 最近の世話で姿が育つ → ずかん・おきゃくさん → 放っておくと弱るが、すぐ戻る。
// 絵はアプリの中と同じ自作のドット絵（SlimeFigure）。以前は最初の素材の GIF で、ログインして中に入ると見た目が変わっていた（#259）
// せっていの「使い方をもう一度見る」からも開ける
type Visual = { form: Form } | 'book'
const PAGES: { icon: IconName; title: string; body: string; visual: Visual }[] = [
  {
    icon: 'timer', title: '世話を選んで、集中する',
    body: 'ごはん・あそぶ・トレーニングから1つ選んで「はじめる」を押します。最後まで集中すると、選んだ世話ができます。',
    visual: { form: 'nonbiri' },
  },
  {
    icon: 'dumbbell', title: '最近の世話で、姿が育つ',
    body: '直近7日間にどの世話を多くしたかで、姿が変わります。トレーニングが多いとムキムキ、ごはんが多いとぽっちゃりに。',
    visual: { form: 'muscle' },
  },
  {
    icon: 'log', title: 'ずかんを埋めよう',
    body: `見た姿はずかんに残り、まだの姿は影とヒントで見えます。その日に合わせて${GUEST_MINUTES}分（25分を3回）集中すると、おきゃくさんも来ます。`,
    visual: 'book',
  },
  {
    icon: 'sleep', title: '放っておくと弱るけど、すぐ戻る',
    body: 'おなかとごきげんは少しずつ減り、からっぽになるととけちゃいます。いなくなることはなく、世話をすればすぐ戻ります。',
    visual: { form: 'melted' },
  },
]

// 3枚目の絵: ずかんのように、まだ見ていない姿の影を並べ、おきゃくさんを1ぴき添える
const BOOK_FORMS: Form[] = ['chubby', 'bouncy', 'round']

function PageVisual({ visual }: { visual: Visual }) {
  if (visual === 'book') {
    return (
      <div className="onb-visual onb-book" data-testid="onb-book">
        {BOOK_FORMS.map(f => (
          <div key={f} className="onb-book-card">
            <SlimeFigure art={formArt(f, true)} size={44} filter={SILHOUETTE} starFilter={SILHOUETTE} cheekFilter={SILHOUETTE} />
            <span className="onb-book-name">？？？</span>
          </div>
        ))}
        <div className="onb-book-card">
          <PixelArt art={GUESTS[0].art} className="onb-guest" />
          <span className="onb-book-name">{GUESTS[0].name}</span>
        </div>
      </div>
    )
  }
  return (
    <div className="onb-visual">
      <SlimeFigure art={formArt(visual.form, true)} size={96} filter={BASE_FILTER} />
    </div>
  )
}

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
        <PageVisual visual={page.visual} />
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
