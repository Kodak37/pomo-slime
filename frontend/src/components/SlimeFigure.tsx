import type { CSSProperties } from 'react'
import { PixelArt } from '../art/PixelArt'
import { ITEM_ART, type ItemName } from '../art/items'
import { artSize } from '../art/furniture'
import type { SlimeArt } from '../art/slimeArt'

// スライムの絵と、頭にのせる帽子。部屋・きせかえ・イラスト帳で同じものを使う。
// 帽子は絵ごとの頭の位置（SlimeArt.headTop / headCenterX）に合わせて置く。
// 以前は GIF の枠の上に帽子を積んでいて、枠の上の余白のぶん頭から浮いていた（#85）

// 帽子の幅（スライムの高さに対する割合）と、頭にかぶさる深さ（帽子の高さに対する割合）
const HAT_WIDTH = 0.4
const HAT_SINK = 0.3

const HATS: Record<string, ItemName | undefined> = { crown: 'crown', santa: 'santa', helmet: 'helmet' }

export function SlimeFigure({ art, size, filter, flip = false, hatType = 'none', className, style }: {
  art: SlimeArt
  /** 絵の高さ（px）。幅は絵の縦横比から決まる */
  size: number
  filter?: string
  /** 左右反転（歩く向き）。帽子も頭の位置に合わせて動かす */
  flip?: boolean
  hatType?: string
  className?: string
  style?: CSSProperties
}) {
  const width = size * art.aspect
  const hat = HATS[hatType]
  let hatEl = null
  if (hat) {
    const item = ITEM_ART[hat]
    const { cols, rows } = artSize(item)
    const w = size * HAT_WIDTH
    const h = w * rows / cols
    const centerX = (flip ? 1 - art.headCenterX : art.headCenterX) * width
    hatEl = <PixelArt art={item} style={{
      position: 'absolute', width: w, height: h,
      left: centerX - w / 2,
      top: size * art.headTop - h * (1 - HAT_SINK),
      zIndex: 1, pointerEvents: 'none',
    }} />
  }
  return (
    <div className={className} style={{ position: 'relative', width, height: size, ...style }}>
      {hatEl}
      <img src={art.src} alt="" draggable={false} style={{
        width, height: size, display: 'block',
        imageRendering: 'pixelated', filter,
        transform: flip ? 'scaleX(-1)' : undefined,
      }} />
    </div>
  )
}
