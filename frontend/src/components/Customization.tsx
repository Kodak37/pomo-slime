import { useState, useEffect } from 'react'
import { apiJson, notifyError } from '../lib/api'
import { Icon } from '../art/Icon'
import { PixelArt } from '../art/PixelArt'
import { ITEM_ART, type ItemName } from '../art/items'
import { slimeColorFilter } from '../lib/slimeColor'

interface Outfit {
  id: number
  name: string
  description: string
  cost: number
  bodyColor: string
  hatType: string
  owned: boolean
  equipped: boolean
}

interface Props {
  coins: number
  onUpdate: () => void
}

// 帽子の種類と絵の対応（部屋のスライムの帽子と同じ絵）
const HAT_ITEM: Record<string, ItemName | undefined> = { crown: 'crown', santa: 'santa', helmet: 'helmet' }
// 色を持たない着せ替え（帽子だけ等）は、部屋の既定の色で描く
const DEFAULT_COLOR = '#4ade80'

export function Customization({ coins, onUpdate }: Props) {
  const [outfits, setOutfits] = useState<Outfit[]>([])

  const load = () => apiJson<Outfit[]>('/api/outfits').then(setOutfits).catch(notifyError)
  useEffect(() => { load() }, [])

  async function buy(id: number) {
    try {
      setOutfits(await apiJson<Outfit[]>(`/api/outfits/${id}/buy`, { method: 'POST' }))
      onUpdate()
    } catch (e) {
      notifyError(e)
    }
  }

  async function equip(id: number) {
    try {
      setOutfits(await apiJson<Outfit[]>(`/api/outfits/${id}/equip`, { method: 'POST' }))
      onUpdate()
    } catch (e) {
      notifyError(e)
    }
  }

  return (
    <div className="pixel-box" style={{ padding: '18px 20px' }}>
      <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 13, color: 'var(--c-text-sub)', marginBottom: 16 }}>
        着せ替え
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {outfits.map(o => {
          const canBuy     = !o.owned && coins >= o.cost
          const cantAfford = !o.owned && coins < o.cost
          return (
            <div key={o.id} style={{
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              padding: '10px 14px',
              background: o.equipped ? 'rgba(245,158,11,0.1)' : 'rgba(0,0,0,0.2)',
              border: `2px solid ${o.equipped ? 'var(--c-accent)' : 'var(--c-line)'}`,
              opacity: cantAfford ? 0.35 : 1,
            }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                {/* その色のスライム（部屋と同じ GIF に同じ色の filter をかける）と、帽子があれば頭に */}
                <div className="outfit-preview">
                  {HAT_ITEM[o.hatType] && <PixelArt art={ITEM_ART[HAT_ITEM[o.hatType]!]} className="outfit-hat" />}
                  <img src="/slime/idle.gif" alt="" className="outfit-slime"
                    style={{ filter: slimeColorFilter(o.bodyColor || DEFAULT_COLOR) }} />
                </div>
                <div>
                  <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 12, color: o.equipped ? 'var(--c-accent)' : 'var(--c-text)' }}>
                    {o.name} {o.equipped && '✓'}
                  </div>
                  <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 11, color: 'var(--c-text-faint)', marginTop: 4 }}>
                    {o.description}
                  </div>
                </div>
              </div>
              <div style={{ flexShrink: 0 }}>
                {o.owned ? (
                  o.equipped ? (
                    <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 11, color: 'var(--c-accent)' }}>装備中</div>
                  ) : (
                    <button onClick={() => equip(o.id)} className="pixel-btn" style={{ padding: '7px 14px', fontSize: 11, background: 'var(--c-surface-2)', color: 'var(--c-text-sub)', borderColor: 'var(--c-line-strong)' }}>
                      装備
                    </button>
                  )
                ) : (
                  <button onClick={() => buy(o.id)} disabled={cantAfford} className="pixel-btn" style={{ padding: '7px 14px', fontSize: 11, background: canBuy ? 'var(--c-accent)' : 'var(--c-surface-2)', color: canBuy ? 'var(--c-on-accent)' : 'var(--c-text-faint)', borderColor: canBuy ? 'var(--c-accent)' : 'var(--c-line)' }}>
                    <Icon name="coin" size="1em" className="icon-inline" />{o.cost}
                  </button>
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
