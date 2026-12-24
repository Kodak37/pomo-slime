
import { apiJson, notifyError } from '../lib/api'
import { unlockAt } from '../lib/unlocks'
import { playSE } from '../lib/se'

// 部屋のテーマ。wall/floor/dot は画面全体の背景、board〜baseTop はスライムの部屋の床と巾木に使う。
// 床（board）は壁よりはっきり明るい色にして、壁と床の境目がひと目で分かるようにしている
const THEMES = [
  { id: 'warm',   label: '暖かい部屋', wall: '#2c1a0e', floor: '#160b03', dot: 'rgba(255,180,80,0.10)', board: '#7a4a24', boardLine: '#5a3416', baseboard: '#1c0e04', baseTop: '#a8652c' },
  { id: 'forest', label: '夜の森',     wall: '#0d1f0d', floor: '#050e05', dot: 'rgba(80,200,80,0.08)',  board: '#4a5a2c', boardLine: '#33401d', baseboard: '#061006', baseTop: '#7a9a46' },
  { id: 'ocean',  label: '海辺',       wall: '#1e4060', floor: '#050a16', dot: 'rgba(80,160,255,0.10)', board: '#c8b080', boardLine: '#9a8458', baseboard: '#050d1a', baseTop: '#c2ab78' },
  { id: 'sakura', label: '桜の部屋',   wall: '#2c1020', floor: '#160608', dot: 'rgba(255,120,160,0.10)', board: '#a89a5a', boardLine: '#5a6a2a', baseboard: '#1a0610', baseTop: '#d08898' },
  { id: 'night',  label: '宇宙',       wall: '#0a0a1f', floor: '#040410', dot: 'rgba(160,80,255,0.10)', board: '#4a4a6a', boardLine: '#2a2a44', baseboard: '#03030c', baseTop: '#8080c8' },
]

interface Props {
  currentTheme: string
  /** 累計の集中回数。この回数で選べるテーマが増える */
  count: number
  onThemeChange: (theme: string) => void
}

export function RoomSettings({ currentTheme, count, onThemeChange }: Props) {
  async function setTheme(id: string) {
    playSE('select')
    try {
      await apiJson('/api/room', { method: 'PUT', body: JSON.stringify({ theme: id }) })
      onThemeChange(id)
    } catch (e) {
      notifyError(e)
    }
  }

  return (
    <div className="pixel-box" style={{ padding: '18px 20px' }}>
      <div style={{ fontFamily: 'var(--ui-font)', fontSize: 13, color: 'var(--c-text-sub)', marginBottom: 16 }}>
        部屋のテーマ
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {THEMES.map(t => {
          const need   = unlockAt('theme', t.id)
          const locked = count < need && currentTheme !== t.id
          return (
          <button
            key={t.id}
            onClick={() => setTheme(t.id)}
            disabled={locked}
            className="pixel-btn"
            style={{
              opacity: locked ? 0.45 : 1,
              display: 'flex', alignItems: 'center', gap: 14,
              padding: '12px 16px',
              background: currentTheme === t.id ? 'rgba(245,158,11,0.12)' : 'rgba(0,0,0,0.2)',
              borderColor: currentTheme === t.id ? 'var(--c-accent)' : 'var(--c-line)',
              textAlign: 'left',
            }}
          >
            {/* プレビュー */}
            <div style={{
              width: 44, height: 30, flexShrink: 0,
              background: t.wall,
              border: '2px solid rgba(255,255,255,0.1)',
              position: 'relative', overflow: 'hidden',
            }}>
              <div style={{
                position: 'absolute', bottom: 0, left: 0, right: 0, height: '35%',
                background: t.board,
                borderTop: `2px solid ${t.baseTop}`,
              }} />
              <div style={{
                position: 'absolute', inset: 0,
                backgroundImage: `radial-gradient(circle, ${t.dot} 1px, transparent 1px)`,
                backgroundSize: '6px 6px',
              }} />
            </div>
            <div style={{ fontFamily: 'var(--ui-font)', fontSize: 12, color: currentTheme === t.id ? 'var(--c-accent)' : 'var(--c-text)' }}>
              {t.label} {currentTheme === t.id && '✓'}
            </div>
            {locked && <div style={{ marginLeft: 'auto', fontFamily: 'var(--ui-font)', fontSize: 11, color: 'var(--c-text-faint)' }}>あと{need - count}回</div>}
          </button>
          )
        })}
      </div>
    </div>
  )
}

export { THEMES }
