import { useEffect, useState } from 'react'
import { apiJson, notifyError } from '../lib/api'
import { slimeColorFilter } from '../lib/slimeColor'
import { unlockAt } from '../lib/unlocks'
import { playSE } from '../lib/se'
import { RoomDecorations, RoomFurniture } from './SlimeRoom'
import { SlimeFigure } from './SlimeFigure'
import { originalArt } from '../art/slimeArt'
import { THEMES } from './RoomSettings'

// きせかえ・部屋のテーマを選ぶ画面（#93）。
// 以前は部屋の下半分に開くパネルの中を縦にスクロールして選んでいて、横長で縦が狭い画面では一覧も結果も見えにくかった（Kodak の指摘）。
// 上に大きなプレビュー、下に横に流れるカードを置き、押すとすぐプレビューに反映、「これにする」で決める。

export type WardrobeTab = 'outfit' | 'room'

interface Outfit { id: number; name: string; description: string; bodyColor: string; hatType: string; owned: boolean; equipped: boolean }

const DEFAULT_COLOR = '#4ade80'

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
  const [outfits, setOutfits] = useState<Outfit[]>([])
  const [pickOutfit, setPickOutfit] = useState<number | null>(null)
  const [pickTheme, setPickTheme] = useState(themeId)

  useEffect(() => {
    apiJson<Outfit[]>('/api/outfits').then(list => {
      setOutfits(list)
      setPickOutfit(list.find(o => o.equipped)?.id ?? 1)
    }).catch(notifyError)
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const equipped = outfits.find(o => o.equipped)
  const shown    = outfits.find(o => o.id === pickOutfit) ?? equipped
  const outfitUsable = (o: Outfit) => o.owned || count >= unlockAt('outfit', o.id)
  const themeUsable  = (id: string) => id === themeId || count >= unlockAt('theme', id)

  const pendingOutfit = tab === 'outfit' && shown && !shown.equipped && outfitUsable(shown)
  const pendingTheme  = tab === 'room' && pickTheme !== themeId && themeUsable(pickTheme)

  async function decide() {
    try {
      if (tab === 'outfit' && shown) {
        setOutfits(await apiJson<Outfit[]>(`/api/outfits/${shown.id}/equip`, { method: 'POST' }))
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
          filter={slimeColorFilter(shown?.bodyColor || DEFAULT_COLOR)} hatType={shown?.hatType} />
      </div>

      {/* 一覧: 横に流れるカード */}
      <div className="wd-list" role="listbox" aria-label={tab === 'outfit' ? 'きせかえ' : '部屋のテーマ'}>
        {tab === 'outfit' && outfits.map(o => {
          const usable = outfitUsable(o)
          const on = o.id === shown?.id
          return (
            <button key={o.id} role="option" aria-selected={on} onClick={() => { playSE('tap'); setPickOutfit(o.id) }}
              className={`pixel-btn wd-card${on ? ' is-on' : ''}${usable ? '' : ' is-locked'}`}>
              <SlimeFigure art={originalArt('idle')} size={56} filter={slimeColorFilter(o.bodyColor || DEFAULT_COLOR)} hatType={o.hatType} />
              <span className="wd-card-name">{o.name}</span>
              <span className="wd-card-sub">{o.equipped ? '着ている' : usable ? o.description : `あと${unlockAt('outfit', o.id) - count}回`}</span>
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
