import type { CSSProperties } from 'react'
import { PixelArt } from '../art/PixelArt'
import { ITEM_ART, type ItemName } from '../art/items'
import { artSize } from '../art/furniture'

// スライムの絵と、頭にのせる帽子。部屋と、きせかえの一覧の見本で同じものを使う。
// 以前は部屋では帽子をGIFの枠の上に積んでいたため、枠の上の透明な余白のぶん頭から浮き、
// 大きさも見本の半分以下で、「雑に乗せた」ように見えていた。

// スライムのGIF（128×128）で、頭のてっぺんは上から23ドット目、頭の中心は左から66ドット目あたり
const HEAD_TOP = 23 / 128
const HEAD_CENTER_X = 66 / 128
// 帽子の幅（スライムの絵の幅に対する割合）と、頭にかぶさる深さ（帽子の高さに対する割合）
const HAT_WIDTH = 0.4
const HAT_SINK = 0.3

const HATS: Record<string, ItemName | undefined> = { crown: 'crown', santa: 'santa', helmet: 'helmet' }

export function SlimeFigure({ src, size, filter, opacity = 1, flip = false, hatType = 'none', className, style }: {
  src: string
  size: number
  filter?: string
  opacity?: number
  /** 左右反転（歩く向き）。帽子も頭の位置に合わせて動かす */
  flip?: boolean
  hatType?: string
  className?: string
  style?: CSSProperties
}) {
  const hat = HATS[hatType]
  let hatEl = null
  if (hat) {
    const art = ITEM_ART[hat]
    const { cols, rows } = artSize(art)
    const w = size * HAT_WIDTH
    const h = w * rows / cols
    const centerX = (flip ? 1 - HEAD_CENTER_X : HEAD_CENTER_X) * size
    hatEl = <PixelArt art={art} style={{
      position: 'absolute', width: w, height: h,
      left: centerX - w / 2,
      top: size * HEAD_TOP - h * (1 - HAT_SINK),
      zIndex: 1, pointerEvents: 'none',
    }} />
  }
  return (
    <div className={className} style={{ position: 'relative', width: size, height: size, ...style }}>
      {hatEl}
      <img src={src} alt="" draggable={false} style={{
        width: size, height: size, display: 'block',
        imageRendering: 'pixelated', filter, opacity,
        transform: flip ? 'scaleX(-1)' : undefined,
        transition: 'opacity 0.4s',
      }} />
    </div>
  )
}
