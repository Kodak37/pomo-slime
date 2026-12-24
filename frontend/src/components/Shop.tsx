import { useState, useEffect } from 'react'
import { apiJson, notifyError } from '../lib/api'
import { Icon } from '../art/Icon'
import { FURNITURE_ART } from '../art/furniture'
import { PixelArt } from '../art/PixelArt'

interface Furniture {
  id: number
  name: string
  emoji: string
  cost: number
  happinessBonus: number
  owned: boolean
  equipped: boolean
}

interface Props {
  coins: number
  onUpdate: () => void
}

export function Shop({ coins, onUpdate }: Props) {
  const [items, setItems] = useState<Furniture[]>([])

  const load = () => apiJson<Furniture[]>('/api/furniture').then(setItems).catch(notifyError)
  useEffect(() => { load() }, [])

  async function buy(id: number) {
    try {
      setItems(await apiJson<Furniture[]>(`/api/furniture/${id}/buy`, { method: 'POST' }))
      onUpdate()
    } catch (e) {
      notifyError(e)
    }
  }

  async function toggle(id: number) {
    try {
      setItems(await apiJson<Furniture[]>(`/api/furniture/${id}/toggle`, { method: 'POST' }))
      onUpdate()
    } catch (e) {
      notifyError(e)
    }
  }

  const totalBonus = items.filter(i => i.equipped).reduce((s, i) => s + i.happinessBonus, 0)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
      {/* ボーナス表示 */}
      {totalBonus > 0 && (
        <div className="pixel-box" style={{ padding: '12px 16px', textAlign: 'center' }}>
          <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 12, color: 'var(--c-good)' }}>
            ✦ 家具ボーナス: コイン +{Math.round(totalBonus * 5)}% UP
          </div>
        </div>
      )}

      <div className="pixel-box" style={{ padding: '18px 20px' }}>
        <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 13, color: 'var(--c-text-sub)', marginBottom: 16 }}>
          家具ショップ
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {items.map(item => {
            const canBuy     = !item.owned && coins >= item.cost
            const cantAfford = !item.owned && coins < item.cost
            return (
              <div key={item.id} style={{
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                padding: '10px 14px',
                background: item.equipped ? 'rgba(74,222,128,0.08)' : 'rgba(0,0,0,0.2)',
                border: `2px solid ${item.equipped ? 'var(--c-good)' : 'var(--c-line)'}`,
                opacity: cantAfford ? 0.35 : 1,
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  {FURNITURE_ART[item.id]
                    ? <PixelArt art={FURNITURE_ART[item.id]} style={{ width: 40, height: 40 }} />
                    : <span style={{ fontSize: 24 }}>{item.emoji}</span>}
                  <div>
                    <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 12, color: item.equipped ? 'var(--c-good)' : 'var(--c-text)' }}>
                      {item.name} {item.equipped && '✓'}
                    </div>
                    <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 11, color: 'var(--c-text-faint)', marginTop: 4 }}>
                      幸福度 +{item.happinessBonus}
                    </div>
                  </div>
                </div>
                <div style={{ flexShrink: 0 }}>
                  {item.owned ? (
                    <button onClick={() => toggle(item.id)} className="pixel-btn" style={{
                      padding: '7px 14px', fontSize: 11,
                      background: item.equipped ? 'var(--c-surface)' : 'var(--c-surface-2)',
                      color: item.equipped ? 'var(--c-good)' : 'var(--c-text-sub)',
                      borderColor: item.equipped ? 'var(--c-good)' : 'var(--c-line-strong)',
                    }}>
                      {item.equipped ? '外す' : '置く'}
                    </button>
                  ) : (
                    <button onClick={() => buy(item.id)} disabled={cantAfford} className="pixel-btn" style={{
                      padding: '7px 14px', fontSize: 11,
                      background: canBuy ? 'var(--c-accent)' : 'var(--c-surface-2)',
                      color: canBuy ? 'var(--c-on-accent)' : 'var(--c-text-faint)',
                      borderColor: canBuy ? 'var(--c-accent)' : 'var(--c-line)',
                    }}>
                      <Icon name="coin" size="1em" className="icon-inline" />{item.cost}
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
