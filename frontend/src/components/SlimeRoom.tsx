import { useState, useEffect, useRef, useCallback } from 'react'
import { Customization } from './Customization'
import { RoomSettings, THEMES } from './RoomSettings'
import { apiJson, notifyError } from '../lib/api'
import { Icon } from '../art/Icon'
import { FURNITURE_ART, UNIT, artSize } from '../art/furniture'
import { PixelArt } from '../art/PixelArt'
import { ITEM_ART } from '../art/items'
import { THEME_SCENES, floorBackground, windowArt } from '../art/themes'
import { slimeColorFilter } from '../lib/slimeColor'
import { DECAY_PER_MIN } from '../lib/hunger'

// 窓の景色は家具より大きく見せる（1ドット＝部屋の高さの1.4%）
const WINDOW_UNIT = 1.4

type SlimeStatus = 'happy' | 'slightly_happy' | 'normal' | 'hungry' | 'dying'
type ActivePanel = 'feed' | 'outfit' | 'room' | null

interface SlimeData {
  name: string
  hunger: number
  coins: number
  pomodoroCount: number
  status: SlimeStatus
  updatedAt: string
  unlocks?: { furniture: number[] }
}

interface Props {
  slime: SlimeData
  bodyColor?: string
  hatType?: string
  themeId?: string
  onNameUpdate: (name: string) => void
  onFeed: (cost: number) => void
  onGameOpen?: () => void
  onThemeChange?: (theme: string) => void
  onUpdate?: () => void
}

// ────────────── 定数 ──────────────
const WALL_RATIO  = 0.65
const FLOOR_MAX_Y = 88  // 床エリアの下限（%）。ボトムバー分を除く

const SPEED: Record<SlimeStatus, number> = {
  dying: 0.04, hungry: 0.14, normal: 0.28, slightly_happy: 0.48, happy: 0.82,
}

const STATUS_CFG: Record<SlimeStatus, { gif: string; label: string; color: string; extraFilter: string; opacity: number }> = {
  dying:          { gif: '/slime/idle.gif', label: '元気がない…',       color: 'var(--c-text-faint)', extraFilter: 'grayscale(85%) brightness(0.45)', opacity: 0.5  },
  hungry:         { gif: '/slime/idle.gif', label: 'おなかすいた…',     color: 'var(--c-bad)', extraFilter: 'saturate(0.5) brightness(0.7)',   opacity: 0.8  },
  normal:         { gif: '/slime/idle.gif', label: 'ふつう〜',           color: 'var(--c-text-sub)', extraFilter: '',                                opacity: 1    },
  slightly_happy: { gif: '/slime/jump.gif', label: 'たのしいな！',       color: 'var(--c-good)', extraFilter: '',                                opacity: 1    },
  happy:          { gif: '/slime/move.gif', label: '元気いっぱい！！',   color: 'var(--c-good)', extraFilter: '',                                opacity: 1    },
}

const FOODS = [
  { name: 'きのこ',   art: 'mushroom' as const, cost: 5,  desc: '+10' },
  { name: 'おにぎり', art: 'onigiri' as const,  cost: 15, desc: '+30' },
  { name: 'ステーキ', art: 'steak' as const,    cost: 30, desc: '+60' },
]


const THRESHOLDS    = [
  { value: 35, label: 'ちょっと元気がなくなる' },
  { value: 15, label: '瀕死になる' },
]

// ────────────── ユーティリティ ──────────────
function buildFilter(bodyColor: string, status: SlimeStatus): string {
  const extra = STATUS_CFG[status].extraFilter
  if (status === 'dying') return extra
  return `${slimeColorFilter(bodyColor)}${extra ? ' ' + extra : ''}`
}

function calcTimeMsg(hunger: number, updatedAt: string): string | null {
  const elapsed = (Date.now() - new Date(updatedAt).getTime()) / 60000
  const eff     = Math.max(0, hunger - elapsed * DECAY_PER_MIN)
  const next    = THRESHOLDS.find(t => eff > t.value)
  if (!next) return null
  const min = (eff - next.value) / DECAY_PER_MIN
  if (min < 1)  return `まもなく${next.label}！`
  if (min < 60) return `約${Math.floor(min)}分後に${next.label}`
  return `約${Math.floor(min / 60)}時間後に${next.label}`
}

// ────────────── 帽子 ──────────────
function Hat({ type }: { type: string }) {
  // 帽子もドット絵（スライムの頭にのるよう、下を少し重ねる）
  if (type === 'crown' || type === 'santa' || type === 'helmet') {
    return <PixelArt art={ITEM_ART[type]} style={{ display: 'block', width: 26, height: 20, margin: '0 auto -6px' }} />
  }
  return null
}

// ────────────── 部屋（壁・巾木・床） ──────────────
// 以前は画面全体の背景に床の帯を描いていたが、部屋の高さと位置がずれ、境目が2本あるように見えていた。
// 部屋の中で壁と床を描き分け、境目には巾木（壁の下の板）を置く
function RoomDecorations({ themeId }: { themeId: string }) {
  const t = THEMES.find(x => x.id === themeId) ?? THEMES[0]
  const scene = THEME_SCENES[t.id] ?? THEME_SCENES.warm
  const floor = floorBackground(scene.floor, t.boardLine)
  const view  = windowArt(scene.view)
  const wallPct = WALL_RATIO * 100
  return (
    <>
      {/* 壁: テーマの色と柄（壁紙・丸太・板・障子・金属パネル） */}
      <div style={{
        position: 'absolute', left: 0, right: 0, top: 0, height: `${wallPct}%`,
        backgroundColor: t.wall,
        backgroundImage: scene.wallPattern,
        backgroundSize: scene.wallPatternSize ?? 'auto',
      }} />

      {/* 窓の外の景色（テーマごと）。家具ではないので動かせない */}
      <PixelArt art={view} style={{
        position: 'absolute', left: '56%', top: '10%',
        height: `${artSize(view).rows * WINDOW_UNIT}%`, aspectRatio: `${artSize(view).cols} / ${artSize(view).rows}`,
        filter: 'drop-shadow(3px 3px 0 rgba(0,0,0,0.4))', pointerEvents: 'none',
      }} />

      {/* 壁の小物（テーマごと） */}
      <PixelArt art={scene.decor} style={{
        position: 'absolute', left: `${scene.decor.x}%`, top: `${scene.decor.y}%`,
        height: `${artSize(scene.decor).rows * UNIT}%`, aspectRatio: `${artSize(scene.decor).cols} / ${artSize(scene.decor).rows}`,
        filter: 'drop-shadow(2px 2px 0 rgba(0,0,0,0.4))', pointerEvents: 'none',
      }} />

      {/* 床: テーマの柄（板張り・砂・たたみ・金属の格子）。壁よりはっきり明るい色 */}
      <div style={{
        position: 'absolute', left: 0, right: 0, top: `${wallPct}%`, bottom: 0,
        backgroundColor: t.board,
        backgroundImage: floor.image,
        backgroundSize: floor.size,
      }} />

      {/* 巾木: 境目に太い板。上に明るい線を入れて、壁から浮いて見えるようにする */}
      <div style={{
        position: 'absolute', left: 0, right: 0,
        top: `calc(${wallPct}% - 10px)`, height: 10,
        background: t.baseboard,
        borderTop: `2px solid ${t.baseTop}`,
        boxShadow: '0 2px 0 rgba(0,0,0,0.4)',
      }} />
    </>
  )
}

// ────────────── 家具（集中した回数で増え、決まった場所に置かれる） ──────────────
// 以前は家具を買ってドラッグで置いていたが、置き場所に悩む手間が「始めやすさ」の邪魔になっていた（docs/VISION.md）。
// 家具ごとに置き場所を決め、壁ぎわ（床との境目）か床の上に立たせる。base は家具の下端（部屋の高さに対する%）
const FURNITURE_SPOTS: Record<number, { left: number; base?: number; top?: number; w?: number; h?: number }> = {
  3: { left: 39, top: 27, w: 11, h: 30 }, // カーテン付きの窓（壁。左上は名前と元気の表示に隠れるので、時計の下に置く）
  2: { left: 2,  base: 70 },             // 本棚
  1: { left: 22, base: 72 },             // 木の机
  5: { left: 54, base: 70 },             // スタンドライト
  6: { left: 86, base: 71 },             // 観葉植物
  4: { left: 30, base: 88 },             // ラグ（床）
  7: { left: 68, base: 80 },             // ぬいぐるみ（床）
}

function RoomFurniture({ ids }: { ids: number[] }) {
  return <>
    {ids.map(id => {
      const art = FURNITURE_ART[id]
      const spot = FURNITURE_SPOTS[id]
      if (!art || !spot) return null
      const { cols, rows } = artSize(art)
      const style: React.CSSProperties = art.stretch
        ? { left: `${spot.left}%`, top: `${spot.top}%`, width: `${spot.w}%`, height: `${spot.h}%` }
        : { left: `${spot.left}%`, top: `${spot.base}%`, height: `${rows * UNIT}%`, aspectRatio: `${cols} / ${rows}`, transform: 'translateY(-100%)' }
      return (
        <PixelArt key={id} art={art} testId="furniture" style={{
          position: 'absolute', ...style,
          // ラグは床に敷くのでスライムより下、ほかも同じ高さに置く（スライムが前を通れるように）
          zIndex: id === 4 ? 4 : 8,
          filter: 'drop-shadow(0 3px 0 rgba(0,0,0,0.35))', pointerEvents: 'none',
        }} />
      )
    })}
  </>
}

// ────────────── パネルモーダル ──────────────
function PanelModal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const [height, setHeight] = useState(320)
  const dragging = useRef(false)
  const startY   = useRef(0)
  const startH   = useRef(0)

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

  function onDragDown(e: React.PointerEvent) {
    dragging.current = true
    startY.current   = e.clientY
    startH.current   = height
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  function onDragMove(e: React.PointerEvent) {
    if (!dragging.current) return
    const newH = Math.max(120, Math.min(560, startH.current + (startY.current - e.clientY)))
    setHeight(newH)
  }
  function onDragUp() { dragging.current = false }

  return (
    <>
      {/* パネル本体 */}
      {/* 下の操作ボタン（room-dock）の上に出す。以前は bottom: 0 で、パネルの下の方がボタンに隠れていた */}
      <div style={{
        position: 'absolute', bottom: 'var(--dock-h)', left: 0, right: 0,
        height, zIndex: 21,
        background: 'rgba(10,5,1,0.96)',
        borderTop: '2px solid rgba(255,255,255,0.12)',
        backdropFilter: 'blur(4px)',
        display: 'flex', flexDirection: 'column',
      }}>
        {/* ドラッグハンドル */}
        <div
          onPointerDown={onDragDown}
          onPointerMove={onDragMove}
          onPointerUp={onDragUp}
          onPointerCancel={onDragUp}
          style={{
            width: '100%', height: 22, flexShrink: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'ns-resize', touchAction: 'none',
          }}
        >
          <div style={{ width: 44, height: 4, background: 'rgba(255,255,255,0.2)', borderRadius: 2 }} />
        </div>
        {/* ヘッダー */}
        <div style={{
          padding: '0 16px 10px',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center',
          flexShrink: 0,
        }}>
          <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 11, color: 'var(--c-text-sub)' }}>{title}</div>
          <button onClick={onClose} className="pixel-btn" style={{ padding: '4px 12px', fontSize: 10 }}>✕ とじる</button>
        </div>
        {/* コンテンツ */}
        <div style={{ flex: 1, overflowY: 'scroll', padding: '0 12px 24px', WebkitOverflowScrolling: 'touch' } as React.CSSProperties}>
          {children}
        </div>
      </div>
    </>
  )
}

// ────────────── メインコンポーネント ──────────────
export function SlimeRoom({
  slime, bodyColor = '#4ade80', hatType = 'none', themeId = 'warm',
  onNameUpdate, onFeed, onGameOpen, onThemeChange, onUpdate,
}: Props) {
  const roomRef        = useRef<HTMLDivElement>(null)
  const [editing, setEditing]       = useState(false)
  const [nameInput, setNameInput]   = useState(slime.name)
  const [activePanel, setActivePanel] = useState<ActivePanel>(null)
  const [isDragging, setIsDragging] = useState(false)
  const isDraggingRef               = useRef(false)

  const floorY = WALL_RATIO * 100 + 5
  const [pos, setPos]         = useState({ x: 45, y: floorY })
  const posRef                = useRef({ x: 45, y: floorY })
  const [target, setTarget]   = useState({ x: 65, y: floorY })
  const [facingLeft, setFacingLeft] = useState(false)
  const [isIdle, setIsIdle]   = useState(false)
  const idleTimer             = useRef<ReturnType<typeof setTimeout> | null>(null)
  const idleScheduled         = useRef(false)

  const cfg        = STATUS_CFG[slime.status] ?? STATUS_CFG.normal
  const imgFilter  = buildFilter(bodyColor, slime.status)
  const timeMsg    = calcTimeMsg(slime.hunger, slime.updatedAt)
  const isCritical = slime.status === 'hungry' || slime.status === 'dying'
  const speed      = SPEED[slime.status] ?? 0.3

  const segs   = 12
  const filled = Math.round((slime.hunger / 100) * segs)
  const barColor = slime.hunger >= 60 ? 'var(--c-good)' : slime.hunger >= 30 ? 'var(--c-accent)' : 'var(--c-bad)'

  const pickTarget = useCallback(() => {
    setTarget({
      x: 8 + Math.random() * 78,
      y: floorY + Math.random() * (FLOOR_MAX_Y - floorY),
    })
  }, [floorY])

  useEffect(() => {
    idleScheduled.current = false
    if (idleTimer.current) { clearTimeout(idleTimer.current); idleTimer.current = null }

    const TICK = 50
    const interval = setInterval(() => {
      if (isDraggingRef.current) return
      const cur  = posRef.current
      const dx   = target.x - cur.x
      const dy   = target.y - cur.y
      const dist = Math.sqrt(dx * dx + dy * dy)

      if (dist < 1.5) {
        if (!idleScheduled.current) {
          idleScheduled.current = true
          setIsIdle(true)
          idleTimer.current = setTimeout(() => {
            idleScheduled.current = false
            setIsIdle(false)
            pickTarget()
          }, 1200 + Math.random() * 2000)
        }
        return
      }

      setFacingLeft(dx > 0)
      const newX = cur.x + (dx / dist) * speed
      const newY = cur.y + (dy / dist) * speed
      posRef.current = { x: newX, y: newY }
      setPos({ x: newX, y: newY })
    }, TICK)

    return () => {
      clearInterval(interval)
      if (idleTimer.current) { clearTimeout(idleTimer.current); idleTimer.current = null }
      idleScheduled.current = false
    }
  }, [target, speed, pickTarget, floorY])

  // idle 中・dying・hungry は待機。happy は歩き、slightly_happy はジャンプ。
  const activeGif =
    !isIdle && slime.status === 'happy'          ? '/slime/move.gif'
    : !isIdle && slime.status === 'slightly_happy' ? '/slime/jump.gif'
    : '/slime/idle.gif'

  function handleSlimePointerDown(e: React.PointerEvent) {
    e.preventDefault()
    isDraggingRef.current = true
    setIsDragging(true)
    setIsIdle(false)
    if (idleTimer.current) { clearTimeout(idleTimer.current); idleTimer.current = null }
    idleScheduled.current = false
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }

  function handleSlimePointerMove(e: React.PointerEvent) {
    if (!isDraggingRef.current || !roomRef.current) return
    const rect = roomRef.current.getBoundingClientRect()
    const x = Math.max(5, Math.min(95, ((e.clientX - rect.left) / rect.width) * 100))
    const y = Math.max(5, Math.min(92, ((e.clientY - rect.top) / rect.height) * 100))
    posRef.current = { x, y }
    setPos({ x, y })
  }

  function handleSlimePointerUp() {
    isDraggingRef.current = false
    setIsDragging(false)
    const clampedY = Math.max(floorY, Math.min(FLOOR_MAX_Y, posRef.current.y))
    posRef.current = { ...posRef.current, y: clampedY }
    setPos(p => ({ ...p, y: clampedY }))
    pickTarget()
  }

  async function saveName() {
    if (!nameInput.trim()) return
    try {
      await apiJson('/api/slime/name', { method: 'PUT', body: JSON.stringify({ name: nameInput.trim() }) })
      onNameUpdate(nameInput.trim())
      setEditing(false)
    } catch (e) {
      notifyError(e) // 21文字以上などで弾かれたときは編集を続けられるよう閉じない
    }
  }

  function togglePanel(panel: ActivePanel) {
    setActivePanel(v => v === panel ? null : panel)
  }


  return (
    <div
      ref={roomRef}
      style={{
        position: 'relative',
        width: '100%',
        height: 'calc(100vh - 155px)',
        overflow: 'hidden',
        userSelect: 'none',
      }}
    >
      <RoomDecorations themeId={themeId} />
      <RoomFurniture ids={slime.unlocks?.furniture ?? []} />


      {/* ────── HUD: 上部 ────── */}
      <div style={{
        position: 'absolute', top: 14, left: 14, right: 14,
        display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start',
        zIndex: 10, pointerEvents: 'none',
      }}>
        {/* 左: 名前 + 空腹 */}
        <div style={{
          background: 'rgba(0,0,0,0.55)', border: '2px solid rgba(255,255,255,0.1)',
          padding: '10px 14px', backdropFilter: 'blur(2px)',
          pointerEvents: 'auto',
        }}>
          {editing ? (
            <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
              <input
                value={nameInput}
                onChange={e => setNameInput(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') saveName(); if (e.key === 'Escape') setEditing(false) }}
                maxLength={12}
                autoFocus
                style={{
                  fontFamily: 'var(--pixel-font)', fontSize: 10,
                  color: 'var(--c-text)', background: 'rgba(0,0,0,0.6)',
                  border: '1px solid var(--c-line-strong)', padding: '4px 8px',
                  outline: 'none', width: 120,
                }}
              />
              <button onClick={saveName}    className="pixel-btn" style={{ padding: '4px 8px', fontSize: 10, background: 'var(--c-accent)', color: 'var(--c-on-accent)', borderColor: 'var(--c-accent)' }}>✓</button>
              <button onClick={() => setEditing(false)} className="pixel-btn" style={{ padding: '4px 8px', fontSize: 10 }}>✕</button>
            </div>
          ) : (
            <div
              onClick={() => { setNameInput(slime.name); setEditing(true) }}
              style={{ fontFamily: 'var(--pixel-font)', fontSize: 13, color: 'var(--c-text-sub)', cursor: 'pointer', marginBottom: 10 }}
            >
              {slime.name} <Icon name="pencil" size="1em" className="icon-inline" />
            </div>
          )}

          <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 12, color: 'var(--c-text-faint)', marginBottom: 6 }}>おなか</div>
          <div style={{ display: 'flex', gap: 2, marginBottom: 5 }}>
            {Array.from({ length: segs }).map((_, i) => (
              <div key={i} style={{
                width: 13, height: 10,
                background: i < filled ? barColor : 'rgba(255,255,255,0.08)',
                border: '1px solid rgba(255,255,255,0.06)',
              }} />
            ))}
          </div>
          <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 12, color: 'var(--c-text-faint)' }}>{slime.hunger}/100</div>

          {timeMsg && (
            <div style={{ marginTop: 8, fontFamily: 'var(--pixel-font)', fontSize: 11, color: isCritical ? 'var(--c-bad)' : 'var(--c-text-faint)', maxWidth: 240 }}>
              {timeMsg}
            </div>
          )}
        </div>

        {/* 右: コイン */}
        <div style={{
          background: 'rgba(0,0,0,0.55)', border: '2px solid rgba(255,255,255,0.1)',
          padding: '12px 16px', backdropFilter: 'blur(2px)',
        }}>
          <span style={{ fontFamily: 'var(--pixel-font)', fontSize: 12, color: 'var(--c-text-faint)' }}>COIN</span>
          <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 18, color: 'var(--c-accent)', marginTop: 6 }}>{slime.coins}</div>
        </div>
      </div>

      {/* ────── スライム（徘徊・ドラッグ） ────── */}
      <div
        onPointerDown={handleSlimePointerDown}
        onPointerMove={handleSlimePointerMove}
        onPointerUp={handleSlimePointerUp}
        onPointerCancel={handleSlimePointerUp}
        style={{
          position: 'absolute',
          left:   `${pos.x}%`,
          top:    `${pos.y}%`,
          transform: `translate(-50%, -100%) scale(${isDragging ? 1.15 : 1})`,
          zIndex: isDragging ? 20 : 10,
          transition: isDragging
            ? 'transform 0.1s'
            : 'left 0.06s linear, top 0.06s linear, transform 0.2s',
          cursor: isDragging ? 'grabbing' : 'grab',
          filter: isDragging ? 'drop-shadow(0 8px 16px rgba(0,0,0,0.6))' : undefined,
          touchAction: 'none',
        }}
      >
        <div className="slime-bubble" style={{ color: cfg.color }}>{cfg.label}</div>

        <Hat type={hatType} />
        <img
          src={activeGif}
          alt="slime"
          style={{
            width: 120,
            height: 120,
            objectFit: 'contain',
            imageRendering: 'pixelated',
            filter: imgFilter,
            opacity: cfg.opacity,
            transform: facingLeft && !isIdle ? 'scaleX(-1)' : 'scaleX(1)',
            transition: 'opacity 0.4s',
            display: 'block',
          }}
        />

        <div style={{
          width: 60, height: 8, marginTop: -4,
          background: 'rgba(0,0,0,0.25)',
          borderRadius: '50%',
          filter: 'blur(3px)',
          marginLeft: 'auto', marginRight: 'auto',
        }} />
      </div>

      {/* ────── オーバーレイパネル ────── */}
      {activePanel === 'feed' && (
        <PanelModal title="ごはんをあげる" onClose={() => setActivePanel(null)}>
          <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', paddingTop: 8 }}>
            {FOODS.map(food => {
              const ok = slime.coins >= food.cost
              return (
                <button
                  key={food.name}
                  onClick={() => { onFeed(food.cost) }}
                  disabled={!ok}
                  className="pixel-btn"
                  style={{
                    display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4,
                    padding: '12px 20px',
                    background: ok ? 'rgba(30,14,4,0.9)' : 'rgba(18,8,3,0.9)',
                    color: ok ? 'var(--c-text)' : 'var(--c-text-faint)',
                    borderColor: ok ? 'var(--c-line-strong)' : 'var(--c-line)',
                    opacity: ok ? 1 : 0.35,
                    minWidth: 90,
                  }}
                >
                  <PixelArt art={ITEM_ART[food.art]} style={{ width: 32, height: 32 }} />
                  <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 10 }}>{food.name}</div>
                  <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 10, color: 'var(--c-text-faint)' }}>満腹{food.desc}</div>
                  <div style={{ fontFamily: 'var(--pixel-font)', fontSize: 10, color: ok ? 'var(--c-accent)' : 'var(--c-text-faint)' }}><Icon name="coin" size="1em" className="icon-inline" />{food.cost}</div>
                </button>
              )
            })}
          </div>
        </PanelModal>
      )}

      {activePanel === 'outfit' && (
        <PanelModal title="きせかえ" onClose={() => setActivePanel(null)}>
          <Customization coins={slime.coins} onUpdate={() => { onUpdate?.() }} />
        </PanelModal>
      )}

      {activePanel === 'room' && onThemeChange && (
        <PanelModal title="へやのテーマ" onClose={() => setActivePanel(null)}>
          <RoomSettings currentTheme={themeId} onThemeChange={t => { onThemeChange(t); }} />
        </PanelModal>
      )}

      {/* ────── HUD: 下部 ──────
          5つを1列に並べる。狭い画面でも折り返さないよう、アイコンの下に文字を置く */}
      <nav className="room-dock">
        <button onClick={() => togglePanel('feed')} className={`pixel-btn room-dock-btn${activePanel === 'feed' ? ' is-active' : ''}`}>
          <span className="room-dock-icon"><Icon name="bowl" /></span>ごはん
        </button>
        <button onClick={() => togglePanel('outfit')} className={`pixel-btn room-dock-btn${activePanel === 'outfit' ? ' is-active' : ''}`}>
          <span className="room-dock-icon"><Icon name="shirt" /></span>きせかえ
        </button>
        {onThemeChange && (
          <button onClick={() => togglePanel('room')} className={`pixel-btn room-dock-btn${activePanel === 'room' ? ' is-active' : ''}`}>
            <span className="room-dock-icon"><Icon name="house" /></span>へや
          </button>
        )}
        {onGameOpen && (
          <button onClick={onGameOpen} className="pixel-btn room-dock-btn">
            <span className="room-dock-icon"><Icon name="game" /></span>あそぶ
          </button>
        )}
      </nav>
    </div>
  )
}
