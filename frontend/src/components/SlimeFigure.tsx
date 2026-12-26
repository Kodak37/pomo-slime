import { useEffect, useState, type CSSProperties } from 'react'
import { PixelArt } from '../art/PixelArt'
import { ITEM_ART, type ItemName } from '../art/items'
import { artSize } from '../art/furniture'
import type { SlimeArt } from '../art/slimeArt'
import { SPRITES, SPRITE_GAP, type SpriteMeta } from '../art/slimeSprites'

// スライムの絵と、頭にのせる帽子。部屋・きせかえ・イラスト帳で同じものを使う。
// 帽子は絵ごとの頭の位置（SlimeArt.headTop / headCenterX）に合わせて置く。
// 以前は GIF の枠の上に帽子を積んでいて、枠の上の余白のぶん頭から浮いていた（#85）
//
// 絵は GIF ではなく、全コマを横に並べた1枚絵を自分で1コマずつ切り替えて出す（#97）。
// GIF だとブラウザが勝手に再生するので、帽子を頭の上下（ジャンプで最大4ドット）に合わせて動かせず、
// 頭だけ沈んで帽子が宙に残り「上から貼っただけ」に見えていた。今は同じコマ番号で絵と帽子を動かす。

// 帽子の幅（スライムの高さに対する割合）と、頭にかぶさる深さ（帽子の高さに対する割合）
const HAT_WIDTH = 0.4
const HAT_SINK = 0.3

const HATS: Record<string, ItemName | undefined> = { crown: 'crown', santa: 'santa', helmet: 'helmet', ribbon: 'ribbon', leaf: 'leaf', catears: 'catears' }

const spriteUrl = (name: string) => `/slime/sprites/${name}.png`
/** 頭の星だけの絵（#121）。からだの絵の上に重ねて、からだとは別の色にする */
const starUrl = (name: string) => `/slime/sprites/${name}-star.png`
/** ほっぺだけの絵（#130）。星と同じ色にするため、からだとは別に重ねる */
const cheekUrl = (name: string) => `/slime/sprites/${name}-cheek.png`

// 姿が変わった瞬間に絵が消えないよう、1枚絵は最初に全部読み込んでおく（合わせて約240KB）
let preloaded = false
function preloadSprites() {
  if (preloaded || typeof Image === 'undefined') return
  preloaded = true
  for (const name of Object.keys(SPRITES)) {
    new Image().src = spriteUrl(name)
    new Image().src = starUrl(name)
    new Image().src = cheekUrl(name)
  }
}

/** 今のコマ番号。絵が変わったら1コマ目から始める（ジャンプが途中から始まらないように） */
function useFrame(sprite: string, meta: SpriteMeta): number {
  const [frame, setFrame] = useState(0)
  useEffect(() => {
    const start = performance.now()
    let last = -1
    let raf = 0
    const tick = (now: number) => {
      const f = Math.floor((now - start) / meta.frameMs) % meta.frames
      if (f !== last) { last = f; setFrame(f) }
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [sprite, meta])
  return frame % meta.frames
}

export function SlimeFigure({ art, size, filter, starFilter, cheekFilter, flip = false, hatType = 'none', className, style }: {
  art: SlimeArt
  /** 絵の高さ（px）。幅は絵の縦横比から決まる */
  size: number
  /** からだにかける filter（色） */
  filter?: string
  /** 頭の星にかける filter（#121）。なければもとのきいろ */
  starFilter?: string
  /** ほっぺにかける filter（#130）。なければもとのピンク */
  cheekFilter?: string
  /** 左右反転（歩く向き）。帽子も頭の位置に合わせて動かす */
  flip?: boolean
  hatType?: string
  className?: string
  style?: CSSProperties
}) {
  useEffect(preloadSprites, [])
  const meta = SPRITES[art.sprite] ?? SPRITES.idle
  const frame = useFrame(art.sprite, meta)
  const width = size * art.aspect
  const scale = size / meta.h
  const stride = (meta.w + SPRITE_GAP) * scale

  const hat = HATS[hatType]
  let hatEl = null
  if (hat) {
    const item = ITEM_ART[hat]
    const { cols, rows } = artSize(item)
    const w = size * HAT_WIDTH
    const h = w * rows / cols
    const centerX = (flip ? 1 - art.headCenterX : art.headCenterX) * width
    const bob = (meta.dy[frame] ?? 0) * scale
    hatEl = <PixelArt art={item} testId="slime-hat" style={{
      position: 'absolute', width: w, height: h,
      left: centerX - w / 2,
      top: size * art.headTop + bob - h * (1 - HAT_SINK),
      zIndex: 1, pointerEvents: 'none',
    }} />
  }
  const name = art.sprite in SPRITES ? art.sprite : 'idle'
  const layer: CSSProperties = {
    width, height: size,
    backgroundRepeat: 'no-repeat',
    backgroundSize: `${(meta.w + SPRITE_GAP) * meta.frames * scale}px ${size}px`,
    backgroundPosition: `${-frame * stride}px 0`,
    // 元より小さく出すときは、ドットを間引かずになめらかに縮める（#152）。
    // pixelated のまま縮めると、ところどころで行と列が抜けて、線の太さがそろわずガビガビに見える
    imageRendering: scale < 1 ? 'auto' : 'pixelated',
    transform: flip ? 'scaleX(-1)' : undefined,
  }
  return (
    <div className={className} style={{ position: 'relative', width, height: size, ...style }}>
      {hatEl}
      <div aria-hidden="true" data-frame={frame} style={{ ...layer, backgroundImage: `url(${spriteUrl(name)})`, filter }} />
      {/* からだの色を回すと星の色も一緒に回るので、星だけの絵を上に重ねて別の色にする */}
      <div aria-hidden="true" style={{ ...layer, position: 'absolute', left: 0, top: 0, backgroundImage: `url(${starUrl(name)})`, filter: starFilter }} />
      <div aria-hidden="true" style={{ ...layer, position: 'absolute', left: 0, top: 0, backgroundImage: `url(${cheekUrl(name)})`, filter: cheekFilter }} />
    </div>
  )
}
