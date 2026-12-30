// タイマー終了の音。設定タブでON/OFFでき、選んだ値はこの端末に保存する
import { readLocal, writeLocal } from './storage'
const SOUND_KEY = 'pomo-slime:sound'

export function isSoundOn(): boolean {
  return readLocal(SOUND_KEY) !== 'off'
}

export function setSoundOn(on: boolean) {
  writeLocal(SOUND_KEY, on ? 'on' : 'off')
}

// 音の部品（AudioContext）はページに1つだけ作って使い回す（#319）。
// 鳴らすたびに作ると増え続け、ブラウザの持てる数の上限を超えると鳴らなくなる。効果音（se.ts）もこれを使う
let ctx: AudioContext | null = null
export function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext()
    // 画面を見ていない間などに止まっていたら起こす（止まったままだと鳴らない）
    if (ctx.state === 'suspended') void ctx.resume().catch(() => {})
    return ctx
  } catch {
    return null
  }
}

// ピコピコと3音（ドット絵の世界に合わせて矩形波）
export function playBeep() {
  const a = audio()
  if (!a) return
  try {
    ;[0, 0.18, 0.36].forEach((t, i) => {
      const osc = a.createOscillator()
      const gain = a.createGain()
      osc.type = 'square'
      osc.frequency.value = [660, 880, 1320][i]
      gain.gain.value = 0.06
      osc.connect(gain).connect(a.destination)
      osc.start(a.currentTime + t)
      osc.stop(a.currentTime + t + 0.14)
    })
  } catch {
    // 音が出せない環境では何もしない
  }
}
