import { useEffect, useRef, useState } from 'react'
import { apiJson, notifyError } from '../lib/api'
import { slimeColorFilter, starColorFilter } from '../lib/slimeColor'
import { COLOR_PARTS, HAT_PARTS, STAR_PARTS, lookOf, type Look } from '../lib/look'
import { unlockAt } from '../lib/unlocks'
import { playSE } from '../lib/se'
import { RoomDecorations, RoomFurniture } from './SlimeRoom'
import { SlimeFigure } from './SlimeFigure'
import { originalArt } from '../art/slimeArt'
import { THEMES } from './RoomSettings'

// きせかえ・部屋のテーマを選ぶ画面（#93）。
// 以前は部屋の下半分に開くパネルの中を縦にスクロールして選んでいて、横長で縦が狭い画面では一覧も結果も見えにくかった（Kodak の指摘）。
// 上に大きなプレビュー、下に横に流れるカードを置き、押すとすぐプレビューに反映、「これにする」で決める。
// きせかえは「からだ（色）」「ほし（頭の星の色）」「あたま（帽子）」を別々に選ぶ（#121）。
// 以前は着せ替えを1つ選ぶと色と帽子がセットで決まり、おうかんを選ぶと必ず金色のからだになっていた（Kodak の指摘）。

export type WardrobeTab = 'outfit' | 'room'

interface Outfit { id: number; owned: boolean }
type Part = 'body' | 'star' | 'hat'

// 頭の星はスライムの絵では数ドットしかなく、カードの小さなスライムでは色の違いが見えない。
// 「ほし」のカードには、星だけの絵（idle-star.png の1コマ目、星のある 9×9 ドット）を大きくして出す
const STAR_BOX = { x: 53, y: 37, size: 9, sheetW: 3120, sheetH: 128 }
function StarChip({ filter, px = 40 }: { filter?: string; px?: number }) {
  const k = px / STAR_BOX.size
  return <span aria-hidden="true" style={{
    display: 'block', width: px, height: px, imageRendering: 'pixelated', filter,
    backgroundImage: 'url(/slime/sprites/idle-star.png)', backgroundRepeat: 'no-repeat',
    backgroundSize: `${STAR_BOX.sheetW * k}px ${STAR_BOX.sheetH * k}px`,
    backgroundPosition: `${-STAR_BOX.x * k}px ${-STAR_BOX.y * k}px`,
  }} />
}
const PART_LABEL: Record<Part, string> = { body: 'からだ', star: 'ほし', hat: 'あたま' }

export function Wardrobe({ initialTab, count, furniture, themeId, onThemeChange, onOutfitChange, onClose }: {
  initialTab: WardrobeTab
  /** 累計の集中回数（解放の判定） */
  count: number
  /** 部屋に置かれている家具（プレビュー用） */
  furniture: number[]
  themeId: string
  onThemeChange: (theme: string) => void
  onOutfitChange: () => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<WardrobeTab>(initialTab)
  const [part, setPart] = useState<Part>('body')
  const [owned, setOwned] = useState<Set<number>>(new Set())
  const [saved, setSaved] = useState<Look | null>(null)
  const [pick, setPick] = useState({ body: 1, star: 0, hat: 0 })
  const [pickTheme, setPickTheme] = useState(themeId)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    apiJson<Outfit[]>('/api/outfits').then(list => setOwned(new Set(list.filter(o => o.owned).map(o => o.id)))).catch(notifyError)
    apiJson<Look>('/api/look').then(l => { setSaved(l); setPick({ body: l.body, star: l.star, hat: l.hat }) }).catch(notifyError)
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // 「からだ・ほし・あたま」や「きせかえ・へや」を切り替えたとき、一覧の横スクロールが前の位置のまま残り、
  // 先頭（いま選んでいるもの）が画面の外に隠れることがあった（#127）。切り替えたら、選んでいるカードが見える位置に戻す
  useEffect(() => {
    const list = listRef.current
    if (!list) return
    const on = list.querySelector<HTMLElement>('.wd-card.is-on')
    list.scrollLeft = on ? Math.max(0, on.offsetLeft - list.offsetLeft - 12) : 0
  }, [tab, part, saved])

  const shown = lookOf(pick.body, pick.star, pick.hat)
  // 0（星のもとのきいろ・帽子なし）はいつでも選べる
  const usable      = (id: number) => id === 0 || owned.has(id) || count >= unlockAt('outfit', id)
  const themeUsable = (id: string) => id === themeId || count >= unlockAt('theme', id)

  const changed = !!saved && (pick.body !== saved.body || pick.star !== saved.star || pick.hat !== saved.hat)
  const pendingOutfit = tab === 'outfit' && changed && usable(pick.body) && usable(pick.star) && usable(pick.hat)
  const pendingTheme  = tab === 'room' && pickTheme !== themeId && themeUsable(pickTheme)

  async function decide() {
    try {
      if (tab === 'outfit') {
        setSaved(await apiJson<Look>('/api/look', { method: 'PUT', body: JSON.stringify(pick) }))
        onOutfitChange()
      } else {
        await apiJson('/api/room', { method: 'PUT', body: JSON.stringify({ theme: pickTheme }) })
        onThemeChange(pickTheme)
      }
      playSE('select')
    } catch (e) {
      playSE('error')
      notifyError(e)
    }
  }

  return (
    <div className="wd" role="dialog" aria-modal="true" aria-label="きせかえとへや">
      <div className="wd-head">
        <div className="wd-tabs" role="tablist">
          {(['outfit', 'room'] as const).map(t => (
            <button key={t} role="tab" aria-selected={tab === t} onClick={() => { playSE('tab'); setTab(t) }}
              className={`pixel-btn wd-tab${tab === t ? ' is-on' : ''}`}>
              {t === 'outfit' ? 'きせかえ' : 'へや'}
            </button>
          ))}
        </div>
        <button onClick={onClose} className="pixel-btn btn-ghost wd-close">✕ とじる</button>
      </div>

      {/* プレビュー: 選んでいるきせかえ・テーマで、部屋とスライムを大きく見せる */}
      <div className="wd-preview">
        <RoomDecorations themeId={tab === 'room' ? pickTheme : themeId} />
        <RoomFurniture ids={furniture} />
        <SlimeFigure art={originalArt('jump')} size={150} className="wd-slime"
          filter={slimeColorFilter(shown.bodyColor)} starFilter={starColorFilter(shown.starColor)} hatType={shown.hatType} />
      </div>

      {tab === 'outfit' && (
        <div className="wd-parts" role="tablist" aria-label="えらぶところ">
          {(['body', 'star', 'hat'] as const).map(p => (
            <button key={p} role="tab" aria-selected={part === p} onClick={() => { playSE('tab'); setPart(p) }}
              className={`pixel-btn wd-part${part === p ? ' is-on' : ''}`}>
              {PART_LABEL[p]}
            </button>
          ))}
        </div>
      )}

      {/* 一覧: 横に流れるカード */}
      <div ref={listRef} className="wd-list" role="listbox" aria-label={tab === 'outfit' ? 'きせかえ' : '部屋のテーマ'}>
        {tab === 'outfit' && (part === 'hat' ? HAT_PARTS : part === 'star' ? STAR_PARTS : COLOR_PARTS).map(item => {
          const ok = usable(item.id)
          const on = item.id === pick[part]
          const isNow = !!saved && item.id === saved[part]
          // カードのスライムは、選んでいる他の部位はそのままに、この部位だけ差し替えた見た目
          const card = lookOf(part === 'body' ? item.id : pick.body, part === 'star' ? item.id : pick.star, part === 'hat' ? item.id : pick.hat)
          return (
            <button key={item.id} role="option" aria-selected={on} onClick={() => { playSE('tap'); setPick(p => ({ ...p, [part]: item.id })) }}
              className={`pixel-btn wd-card${on ? ' is-on' : ''}${ok ? '' : ' is-locked'}`}>
              {part === 'star'
                ? <span className="wd-star-chip"><StarChip filter={starColorFilter(card.starColor)} /></span>
                : <SlimeFigure art={originalArt('idle')} size={56} filter={slimeColorFilter(card.bodyColor)}
                    starFilter={starColorFilter(card.starColor)} hatType={card.hatType} />}
              <span className="wd-card-name">{item.name}</span>
              <span className="wd-card-sub">{isNow ? 'いまの' : ok ? '' : `あと${unlockAt('outfit', item.id) - count}回`}</span>
            </button>
          )
        })}
        {tab === 'room' && THEMES.map(t => {
          const usable = themeUsable(t.id)
          const on = t.id === pickTheme
          return (
            <button key={t.id} role="option" aria-selected={on} onClick={() => { playSE('tap'); setPickTheme(t.id) }}
              className={`pixel-btn wd-card${on ? ' is-on' : ''}${usable ? '' : ' is-locked'}`}>
              <span className="wd-swatch" style={{ background: t.wall }}>
                <span style={{ background: t.board, borderTop: `3px solid ${t.baseTop}` }} />
              </span>
              <span className="wd-card-name">{t.label}</span>
              <span className="wd-card-sub">{t.id === themeId ? 'いまの部屋' : usable ? '' : `あと${unlockAt('theme', t.id) - count}回`}</span>
            </button>
          )
        })}
      </div>

      <div className="wd-foot">
        <button onClick={decide} disabled={!pendingOutfit && !pendingTheme} className="pixel-btn timer-main wd-decide">
          これにする
        </button>
      </div>
    </div>
  )
}
