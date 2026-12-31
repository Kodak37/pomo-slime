import { useState, useEffect, useRef, useCallback } from 'react'
import { THEMES } from './RoomSettings'
import { apiJson, notifyError } from '../lib/api'
import { Icon } from '../art/Icon'
import { FURNITURE_ART, UNIT, artSize } from '../art/furniture'
import { PixelArt } from '../art/PixelArt'
import { SlimeFigure } from './SlimeFigure'
import { slimeArtFor } from '../art/slimeArt'
import { FORM_LABEL, type Form } from '../lib/care'
import { THEME_SCENES, floorBackground, windowArt } from '../art/themes'
import { cheekColorFilter, slimeColorFilter, starColorFilter } from '../lib/slimeColor'
import { DECAY_PER_MIN } from '../lib/hunger'
import { playSE } from '../lib/se'
import { guestById, guestHint } from '../art/guests'
import { prefersReducedMotion, watchReducedMotion } from '../lib/reducedMotion'

// 窓の景色は家具より大きく見せる（1ドット＝部屋の高さの1.4%）
const WINDOW_UNIT = 1.4

type SlimeStatus = 'happy' | 'slightly_happy' | 'normal' | 'hungry' | 'dying'

interface SlimeData {
  name: string
  hunger: number
  pomodoroCount: number
  status: SlimeStatus
  updatedAt: string
  unlocks?: { furniture: number[] }
  mood?: number
  form?: Form
  /** 今日の集中回数（日本時間） */
  todayCount?: number
  /** 今日集中した分（日本時間）。おきゃくさんはこれで決まる（#265） */
  todayMin?: number
  /** 今日来ているおきゃくさん（#136） */
  guest?: string
}

interface Props {
  slime: SlimeData
  bodyColor?: string
  /** 頭の星の色（#121）。空ならもとのきいろ */
  starColor?: string
  hatType?: string
  themeId?: string
  onNameUpdate: (name: string) => void
  /** 次に起きること（あと何回で姿が変わるか・明日もどりそうか、#137） */
  growthHint?: string
  /** 部屋の高さ（CSSの値）。ホームではタイマーの上に収まる高さにする */
  height?: string
  /** スライムの反応（世話・触れ合いのあと）。key が変わるたびに、ひとことを出して少し跳ねる */
  reaction?: { key: number; text: string; ms?: number }
  /** きせかえ・へやの画面を開く */
  onOpenWardrobe?: (tab: 'outfit' | 'room') => void
  /** スライムずかん（#87）を開く */
  onOpenBook?: () => void
}

// ────────────── 定数 ──────────────
const WALL_RATIO  = 0.65
const FLOOR_MAX_Y = 88  // 床エリアの下限（%）。ボトムバー分を除く
// 「動きを減らす」設定のときに止まっている場所（床の真ん中あたり、#215）
const REDUCED_MOTION_POS = { x: 45, y: (WALL_RATIO * 100 + 5 + FLOOR_MAX_Y) / 2 }

// 姿ごとの歩く速さ。とけているときはほとんど動かない
const SPEED: Record<Form, number> = {
  melted: 0.03, hungry: 0.12, sulky: 0.14,
  dossiri: 0.14, chubby: 0.18, nonbiri: 0.24, round: 0.32, king: 0.36,
  muscle: 0.6, gorigori: 0.7, bouncy: 0.82, kirakira: 0.9,
}

// 部屋のスライムの大きさ。元の絵（1コマ128ドット）と同じにする。
// 以前は120で、元より少し縮めていたため、ドットの行と列が間引かれてガビガビに見えていた（#152）
const SLIME_SIZE = 128
// 絵の中の足元の高さ（上からの割合）。元の絵もそれぞれの姿の絵も、足元は128ドット中の109ドット目
const FEET = 109 / 128
// 影の横幅（絵の横幅に対する割合）。横に広がる姿ほど大きく
const SHADOW_WIDTH: Partial<Record<Form, number>> = {
  melted: 0.9, dossiri: 0.78, chubby: 0.7, round: 0.66, king: 0.7, nonbiri: 0.62, hungry: 0.62,
  muscle: 0.55, gorigori: 0.6, bouncy: 0.5, kirakira: 0.5, sulky: 0.55,
}

// ひとことの色（よい・わるい・ふつう）
const FORM_COLOR: Record<Form, string> = {
  melted: 'var(--c-bad)', hungry: 'var(--c-bad)', sulky: 'var(--c-text-sub)', nonbiri: 'var(--c-text-sub)',
  muscle: 'var(--c-good)', chubby: 'var(--c-good)', bouncy: 'var(--c-good)', round: 'var(--c-good)',
  gorigori: 'var(--c-good)', dossiri: 'var(--c-good)', kirakira: 'var(--c-good)', king: 'var(--c-good)',
}


// おなかが減っていった先に変わる姿（care.go の calcForm と同じ境目）。
// 言い方は実際に変わる姿の名前にそろえ、「瀕死」のような怖がらせる言葉は使わない（docs/VISION.md「責める言葉は出さない」、#109）
const THRESHOLDS    = [
  { value: 35, label: 'はらぺこになる' },
  { value: 15, label: 'とけちゃう' },
]

// ────────────── ユーティリティ ──────────────

function calcTimeMsg(hunger: number, updatedAt: string): string | null {
  const elapsed = (Date.now() - new Date(updatedAt).getTime()) / 60000
  const eff     = Math.max(0, hunger - elapsed * DECAY_PER_MIN)
  const next    = THRESHOLDS.find(t => eff > t.value)
  if (!next) return null
  const min = (eff - next.value) / DECAY_PER_MIN
  if (min < 1)  return `もうすぐ${next.label}`
  if (min < 60) return `約${Math.floor(min)}分後に${next.label}`
  return `約${Math.floor(min / 60)}時間後に${next.label}`
}

// ────────────── 状態のメーター ──────────────
function StatBar({ label, value, segs }: { label: string; value: number; segs: number }) {
  const filled = Math.round((value / 100) * segs)
  const color = value >= 60 ? 'var(--c-good)' : value >= 30 ? 'var(--c-accent)' : 'var(--c-bad)'
  return (
    <div style={{ marginBottom: 6 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'var(--ui-font)', fontSize: 12, color: 'var(--c-text-faint)', marginBottom: 4 }}>
        <span>{label}</span><span style={{ fontFamily: 'var(--num-font)', fontSize: 10 }}>{value}</span>
      </div>
      <div style={{ display: 'flex', gap: 2 }} role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={100}>
        {Array.from({ length: segs }).map((_, i) => (
          <div key={i} style={{ width: 13, height: 8, background: i < filled ? color : 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.06)' }} />
        ))}
      </div>
    </div>
  )
}

// ────────────── 部屋（壁・巾木・床） ──────────────
// 以前は画面全体の背景に床の帯を描いていたが、部屋の高さと位置がずれ、境目が2本あるように見えていた。
// 部屋の中で壁と床を描き分け、境目には巾木（壁の下の板）を置く
export function RoomDecorations({ themeId }: { themeId: string }) {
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

// ────────────── 家具（集中した時間で増え（25分で1回分）、決まった場所に置かれる） ──────────────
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

// おきゃくさん（#136）: その日に3回集中すると、その日だけ部屋の左の床に来る。触るとひとこと
const GUEST_UNIT = 1.1
function GuestVisitor({ id }: { id?: string }) {
  const guest = guestById(id)
  const [talking, setTalking] = useState(false)
  useEffect(() => {
    if (!talking) return
    const t = setTimeout(() => setTalking(false), 2600)
    return () => clearTimeout(t)
  }, [talking])
  if (!guest) return null
  const { cols, rows } = artSize(guest.art)
  return (
    <button
      type="button"
      className="guest"
      data-testid="guest"
      aria-label={`おきゃくさん: ${guest.name}`}
      onClick={() => { playSE('pet'); setTalking(true) }}
      style={{ height: `${rows * GUEST_UNIT}%`, aspectRatio: `${cols} / ${rows}` }}
    >
      <span className="slime-bubble guest-bubble" aria-live="polite">{talking ? guest.line : `${guest.name}が きた`}</span>
      <PixelArt art={guest.art} className="guest-art" />
    </button>
  )
}

export function RoomFurniture({ ids }: { ids: number[] }) {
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


// ────────────── メインコンポーネント ──────────────
export function SlimeRoom({
  slime, bodyColor = '#4ade80', starColor = '', hatType = 'none', themeId = 'warm',
  onNameUpdate, height = 'calc(100vh - 155px)', reaction, onOpenWardrobe, onOpenBook, growthHint,
}: Props) {
  const roomRef        = useRef<HTMLDivElement>(null)
  const [editing, setEditing]       = useState(false)
  const [nameInput, setNameInput]   = useState(slime.name)
  const [isDragging, setIsDragging] = useState(false)
  const isDraggingRef               = useRef(false)

  const floorY = WALL_RATIO * 100 + 5
  // 端末の「動きを減らす」設定（#215）。入っていれば歩きまわらず、床の真ん中あたりで止まっている。
  // ドラッグで動かすのはそのまま。開いたまま設定を変えても反映する
  const [reduceMotion, setReduceMotion] = useState(() => prefersReducedMotion())
  const startPos = reduceMotion ? REDUCED_MOTION_POS : { x: 45, y: floorY }
  const [pos, setPos]         = useState(startPos)
  const posRef                = useRef(startPos)
  const [target, setTarget]   = useState({ x: 65, y: floorY })
  const [facingLeft, setFacingLeft] = useState(false)
  const [isIdle, setIsIdle]   = useState(false)
  const idleTimer             = useRef<ReturnType<typeof setTimeout> | null>(null)
  const idleScheduled         = useRef(false)

  // 姿は絵そのもので表す（#87）。色は着せ替えの色だけ
  const form: Form = slime.form ?? 'nonbiri'
  const imgFilter  = slimeColorFilter(bodyColor)
  const timeMsg    = calcTimeMsg(slime.hunger, slime.updatedAt)
  const isCritical = slime.status === 'hungry' || slime.status === 'dying'
  const speed      = SPEED[form] ?? 0.3

  const segs   = 12

  // 世話・触れ合いの反応: しばらくひとことを出して跳ねる
  // 新しい反応が来たらすぐ出し、時間がたったら「出し終えた反応」として覚えて消す。
  // 出す・出さないは反応と「出し終えた反応」から決まるので、effect の中で出す側の setState をしない（#293）
  const [shownReaction, setShownReaction] = useState<Props['reaction']>()
  const reacting = reaction && reaction !== shownReaction ? reaction.text : null
  useEffect(() => {
    if (!reaction) return
    const id = setTimeout(() => setShownReaction(reaction), reaction.ms ?? 2200)
    return () => clearTimeout(id)
  }, [reaction])

  // 開いたまま「動きを減らす」を入れたら、床の真ん中に置く。歩いている途中でも、その場の待機の絵にする。
  // 端末の設定が変わったという知らせを受けたときに変える（effect の中で setState しない、#293）
  useEffect(() => watchReducedMotion(reduce => {
    setReduceMotion(reduce)
    setIsIdle(false)
    if (reduce) {
      posRef.current = REDUCED_MOTION_POS
      setPos(REDUCED_MOTION_POS)
    }
  }), [])

  const pickTarget = useCallback(() => {
    setTarget({
      x: 8 + Math.random() * 78,
      y: floorY + Math.random() * (FLOOR_MAX_Y - floorY),
    })
  }, [floorY])

  useEffect(() => {
    idleScheduled.current = false
    if (idleTimer.current) { clearTimeout(idleTimer.current); idleTimer.current = null }
    // 動きを減らす設定のときは歩かない。その場の待機の絵（まばたきなど小さなコマ送り）だけにする（下の idle）
    if (reduceMotion) return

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
  }, [target, speed, pickTarget, floorY, reduceMotion])

  // idle 中・dying・hungry は待機。happy は歩き、slightly_happy はジャンプ。
  // 動きを減らす設定のときは、つまんで動かしている間のほかは待機の絵
  const idle = !isDragging && (reduceMotion || isIdle)
  const art = slimeArtFor(form, !idle)

  function handleSlimePointerDown(e: React.PointerEvent) {
    playSE('squish')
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



  return (
    <div
      ref={roomRef}
      style={{
        position: 'relative',
        width: '100%',
        height,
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
        {/* 左: 名前 + 元気 */}
        <div className="room-hud" style={{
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
                aria-label="スライムの名前"
                className="name-input"
              />
              <button onClick={saveName} aria-label="名前を保存" className="pixel-btn" style={{ padding: '4px 8px', fontSize: 10, background: 'var(--c-accent)', color: 'var(--c-on-accent)', borderColor: 'var(--c-accent)' }}>✓</button>
              <button onClick={() => setEditing(false)} aria-label="名前の変更をやめる" className="pixel-btn" style={{ padding: '4px 8px', fontSize: 10 }}>✕</button>
            </div>
          ) : (
            // キーボードと読み上げでも名前を変えられるよう、ボタンにする（#170）
            <button
              type="button"
              className="name-btn"
              aria-label={`${slime.name}（名前を変える）`} /* 見えている名前を読み上げの名前の頭に入れる（声で操作する人が「○○」と言って押せるように、#283） */
              onClick={() => { setNameInput(slime.name); setEditing(true) }}
            >
              {slime.name} <Icon name="pencil" size="1em" className="icon-inline" />
            </button>
          )}

          <StatBar label="おなか" value={slime.hunger} segs={segs} />
          {slime.mood !== undefined && <StatBar label="ごきげん" value={slime.mood} segs={segs} />}

          {timeMsg && (
            <div style={{ marginTop: 8, fontFamily: 'var(--ui-font)', fontSize: 11, color: isCritical ? 'var(--c-bad)' : 'var(--c-text-faint)', maxWidth: 240 }}>
              {timeMsg}
            </div>
          )}
          {growthHint && (
            <div className="growth-hint">
              <Icon name="slime" size="1em" className="icon-inline" />{growthHint}
            </div>
          )}
          {guestHint(slime.todayMin ?? 0, slime.guest) && (
            <div className="growth-hint guest-hint">{guestHint(slime.todayMin ?? 0, slime.guest)}</div>
          )}
        </div>
      </div>

      <GuestVisitor id={slime.guest} />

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
          // おきゃくさん（z 11、#161）より手前（下）にいるときだけ前に出す。奥にいるときは、おきゃくさんとふきだしが隠れない
          zIndex: isDragging ? 20 : pos.y > 84 ? 12 : 10,
          transition: isDragging
            ? 'transform 0.1s'
            : 'left 0.06s linear, top 0.06s linear, transform 0.2s',
          cursor: isDragging ? 'grabbing' : 'grab',
          filter: isDragging ? 'drop-shadow(0 8px 16px rgba(0,0,0,0.6))' : undefined,
          touchAction: 'none',
        }}
      >
        <div className="slime-bubble" aria-live="polite" style={{ color: reacting ? 'var(--c-good)' : FORM_COLOR[form] }}>
          {reacting ?? FORM_LABEL[form]}
        </div>

        <SlimeFigure
          art={art}
          size={SLIME_SIZE}
          className={reacting ? 'slime-react' : undefined}
          filter={imgFilter}
          starFilter={starColorFilter(starColor)}
          cheekFilter={cheekColorFilter(starColor)}
          flip={facingLeft && !idle}
          hatType={hatType}
        />

        {/* 足元の影（#152）。絵の枠の下には透明なすき間があるので、足元の高さまで上げ、姿の横幅に合わせる */}
        <div style={{
          width: SLIME_SIZE * art.aspect * (SHADOW_WIDTH[form] ?? 0.55), height: 8,
          marginTop: -Math.round(SLIME_SIZE * (1 - FEET)) - 5,
          background: 'rgba(0,0,0,0.28)',
          borderRadius: '50%',
          filter: 'blur(2px)',
          marginLeft: 'auto', marginRight: 'auto',
          position: 'relative', zIndex: -1,
        }} />
      </div>

      {/* ────── オーバーレイパネル ────── */}

      {/* ────── HUD: 下部 ──────
          5つを1列に並べる。狭い画面でも折り返さないよう、アイコンの下に文字を置く */}
      <nav className="room-dock" aria-label="きせかえ・へや・ずかん">
        <button onClick={() => { playSE('tap'); onOpenWardrobe?.('outfit') }} className="pixel-btn room-dock-btn">
          <span className="room-dock-icon"><Icon name="shirt" /></span>きせかえ
        </button>
        {onOpenWardrobe && (
          <button onClick={() => { playSE('tap'); onOpenWardrobe('room') }} className="pixel-btn room-dock-btn">
            <span className="room-dock-icon"><Icon name="house" /></span>へや
          </button>
        )}
        {onOpenBook && (
          <button onClick={() => { playSE('tap'); onOpenBook() }} className="pixel-btn room-dock-btn">
            <span className="room-dock-icon"><Icon name="log" /></span>ずかん
          </button>
        )}
      </nav>
    </div>
  )
}
