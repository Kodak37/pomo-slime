import type { CSSProperties, ReactElement } from 'react'
import { artSize, type Art } from './furniture'

/** 横に同じ色が続くところを1つの四角にまとめて描く（要素数を減らすため） */
export function PixelArt({ art, style, className, testId }: { art: Art; style?: CSSProperties; className?: string; testId?: string }) {
  const { cols, rows } = artSize(art)
  const rects: ReactElement[] = []
  art.rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const ch = row[x]
      let run = 1
      while (x + run < row.length && row[x + run] === ch) run++
      const fill = art.colors[ch]
      if (ch !== '.' && fill) rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={run} height={1} fill={fill} />)
      x += run
    }
  })
  return (
    <svg
      viewBox={`0 0 ${cols} ${rows}`}
      preserveAspectRatio={art.stretch ? 'none' : 'xMidYMax meet'}
      shapeRendering="crispEdges"
      className={className}
      style={style}
      aria-hidden="true"
      data-testid={testId}
    >
      {rects}
    </svg>
  )
}
