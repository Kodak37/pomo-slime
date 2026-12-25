// スライムの色。GIF は水色（Hue 200°）なので、着せ替えの色との色相の差だけ hue-rotate で回す。
// 部屋のスライムと着せ替えの選択肢で同じ見た目にするため、ここにまとめている

const BASE_HUE = 200
/** グレー系の色。色相を回しただけでは灰色にならないので、彩度も落とす */
const GRAY = '#94a3b8'

export function hexToHue(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16) / 255
  const g = parseInt(hex.slice(3, 5), 16) / 255
  const b = parseInt(hex.slice(5, 7), 16) / 255
  const max = Math.max(r, g, b), min = Math.min(r, g, b)
  if (max === min) return 0
  const d = max - min
  let h = 0
  if (max === r)      h = ((g - b) / d + (g < b ? 6 : 0)) / 6
  else if (max === g) h = ((b - r) / d + 2) / 6
  else                h = ((r - g) / d + 4) / 6
  return Math.round(h * 360)
}

/** 着せ替えの色を、スライムの GIF にかける CSS filter にする */
export function slimeColorFilter(bodyColor: string): string {
  const rotate = hexToHue(bodyColor) - BASE_HUE
  return `hue-rotate(${rotate}deg)${bodyColor === GRAY ? ' saturate(0.25)' : ''}`
}

/** 頭の星のもとの色相（きいろ） */
const STAR_HUE = 50

/** 頭の星の色を、星だけの絵（*-star.png、#121）にかける CSS filter にする。空ならもとのきいろのまま */
export function starColorFilter(starColor: string): string | undefined {
  if (!starColor) return undefined
  const rotate = hexToHue(starColor) - STAR_HUE
  return `hue-rotate(${rotate}deg)${starColor === GRAY ? ' saturate(0.15) brightness(1.1)' : ''}`
}

/** ほっぺのもとの色相（うすいピンク） */
const CHEEK_HUE = 310

/**
 * ほっぺの色（#130）。頭の星の色を変えたら、ほっぺも同じ色にする（もとの絵でも星とほっぺが顔の差し色になっている）。
 * 空ならもとのピンクのまま。ほっぺはもとの色がうすいので、少し彩度を上げて色の違いが分かるようにする
 */
export function cheekColorFilter(starColor: string): string | undefined {
  if (!starColor) return undefined
  if (starColor === GRAY) return 'saturate(0)'
  return `hue-rotate(${hexToHue(starColor) - CHEEK_HUE}deg) saturate(1.6)`
}
