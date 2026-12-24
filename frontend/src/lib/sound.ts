// タイマー終了の音。設定タブでON/OFFでき、選んだ値はこの端末に保存する
const SOUND_KEY = 'pomo-slime:sound'

export function isSoundOn(): boolean {
  return localStorage.getItem(SOUND_KEY) !== 'off'
}

export function setSoundOn(on: boolean) {
  localStorage.setItem(SOUND_KEY, on ? 'on' : 'off')
}

// ピコピコと3音（ドット絵の世界に合わせて矩形波）
export function playBeep() {
  try {
    const ctx = new AudioContext()
    ;[0, 0.18, 0.36].forEach((t, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'square'
      osc.frequency.value = [660, 880, 1320][i]
      gain.gain.value = 0.06
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + t)
      osc.stop(ctx.currentTime + t + 0.14)
    })
  } catch {
    // 音が出せない環境では何もしない
  }
}
