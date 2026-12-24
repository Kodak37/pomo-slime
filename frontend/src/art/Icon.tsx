import type { ReactElement } from 'react'
import { ICONS, type IconName } from './icons'

/** ドット絵アイコン。大きさは文字に合わせ（既定 1.2em）、色は文字色を使う */
export function Icon({ name, size = '1.2em', className }: { name: IconName; size?: string | number; className?: string }) {
  const rows = ICONS[name]
  const rects: ReactElement[] = []
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const ch = row[x]
      let run = 1
      while (x + run < row.length && row[x + run] === ch) run++
      if (ch !== '.') {
        rects.push(<rect key={`${x}-${y}`} x={x} y={y} width={run} height={1} fill="currentColor" opacity={ch === '+' ? 0.45 : 1} />)
      }
      x += run
    }
  })
  return (
    <svg viewBox="0 0 12 12" width={size} height={size} shapeRendering="crispEdges"
      className={`pixel-icon${className ? ` ${className}` : ''}`} aria-hidden="true">
      {rects}
    </svg>
  )
}
