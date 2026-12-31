// スライムのおなかの減り方。サーバーの effectiveHungerSQL（backend/model/slime.go）と同じ速さ:
// 28.8分で1減る（1日で50、2日で100→0）。1日に25分×2回集中すれば保てる
export const DECAY_PER_MIN = 1 / 28.8
