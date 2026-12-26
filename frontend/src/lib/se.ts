// 効果音（#88）。音源は使わず、Web Audio でその場で合成する（素材のライセンスやお金の心配がない）。
// ドット絵の世界に合わせて、矩形波・三角波を中心にした短い音。せっていの「音」がOFFなら鳴らさない。
// 集中中は鳴らさない（作業の邪魔をしない: docs/VISION.md）。鳴らすのは操作した瞬間と、終わったときだけ
import { isSoundOn } from './sound'

export type SoundName =
  | 'tap' | 'select' | 'tab' | 'start' | 'error'
  | 'food' | 'play' | 'train' | 'pet' | 'squish' | 'unlock' | 'goal'

let ctx: AudioContext | null = null
function audio(): AudioContext | null {
  try {
    ctx ??= new AudioContext()
    if (ctx.state === 'suspended') void ctx.resume()
    return ctx
  } catch {
    return null
  }
}

type Note = {
  at: number            // 鳴り始め（秒）
  len: number           // 長さ（秒）
  freq: number          // 高さ（Hz）
  to?: number           // 鳴っている間にこの高さまで動かす
  type?: OscillatorType
  vol?: number
}

// ノイズ（もぐもぐ・しゅっ）用
function noise(a: AudioContext, at: number, len: number, vol: number, lowpass: number) {
  const buf = a.createBuffer(1, Math.ceil(a.sampleRate * len), a.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  const src = a.createBufferSource()
  src.buffer = buf
  const f = a.createBiquadFilter()
  f.type = 'lowpass'
  f.frequency.value = lowpass
  const g = a.createGain()
  const t = a.currentTime + at
  g.gain.setValueAtTime(vol, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  src.connect(f).connect(g).connect(a.destination)
  src.start(t)
  src.stop(t + len)
}

function tone(a: AudioContext, n: Note) {
  const osc = a.createOscillator()
  const g = a.createGain()
  const t = a.currentTime + n.at
  osc.type = n.type ?? 'square'
  osc.frequency.setValueAtTime(n.freq, t)
  if (n.to) osc.frequency.exponentialRampToValueAtTime(n.to, t + n.len)
  const vol = n.vol ?? 0.05
  // 立ち上がりと消え際をなめらかにして、プツッという音を防ぐ
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + n.len)
  osc.connect(g).connect(a.destination)
  osc.start(t)
  osc.stop(t + n.len + 0.02)
}

/** 音の中身。テストで並びを確かめられるよう、データとして持つ */
export const SOUNDS: Record<SoundName, { notes: Note[]; noise?: { at: number; len: number; vol: number; lowpass: number }[] }> = {
  // ボタンを押した: 短いクリック
  tap:    { notes: [{ at: 0, len: 0.04, freq: 1200, type: 'square', vol: 0.03 }] },
  // 選んだ: 2音
  select: { notes: [{ at: 0, len: 0.06, freq: 880, vol: 0.04 }, { at: 0.06, len: 0.08, freq: 1320, vol: 0.04 }] },
  // タブを切り替えた: ごく小さい音
  tab:    { notes: [{ at: 0, len: 0.05, freq: 660, type: 'triangle', vol: 0.05 }] },
  // 集中を始めた: ド・ミ・ソと上がる
  start:  { notes: [523, 659, 784, 1047].map((f, i) => ({ at: i * 0.07, len: 0.1, freq: f, vol: 0.045 })) },
  // できなかった: 低いブッ
  error:  { notes: [{ at: 0, len: 0.12, freq: 150, to: 110, type: 'square', vol: 0.05 }] },
  // ごはん: もぐもぐ（短いノイズ3回）と、最後に満足げな音
  food:   {
    notes: [{ at: 0.45, len: 0.18, freq: 660, to: 990, type: 'triangle', vol: 0.06 }],
    noise: [0, 0.14, 0.28].map(at => ({ at, len: 0.09, vol: 0.12, lowpass: 900 })),
  },
  // あそぶ: ぽよんぽよんと跳ねる
  play:   { notes: [0, 0.16, 0.32].map((at, i) => ({ at, len: 0.14, freq: 300 + i * 120, to: 700 + i * 160, type: 'sine' as const, vol: 0.08 })) },
  // トレーニング: ドン・ドン・しゅっ
  train:  {
    notes: [0, 0.18].map(at => ({ at, len: 0.12, freq: 140, to: 70, type: 'sine' as const, vol: 0.14 })),
    noise: [{ at: 0.38, len: 0.18, vol: 0.06, lowpass: 3000 }],
  },
  // なでた: やわらかく上がる音
  pet:    { notes: [{ at: 0, len: 0.12, freq: 880, to: 1320, type: 'sine', vol: 0.06 }, { at: 0.12, len: 0.16, freq: 1320, to: 1760, type: 'sine', vol: 0.05 }] },
  // スライムをつかんだ: ぷにっと下がる音
  squish: { notes: [{ at: 0, len: 0.12, freq: 420, to: 180, type: 'sine', vol: 0.09 }] },
  // 新しいものが増えた: きらきらの分散和音
  // 1日の目標に届いた（#135）: ド・ミ・ソ・ド と上がって、最後の高いドを長くのばすファンファーレ
  goal:   { notes: [
    ...[523, 659, 784].map((f, i) => ({ at: i * 0.11, len: 0.1, freq: f, vol: 0.05 })),
    { at: 0.33, len: 0.12, freq: 1047, vol: 0.05 },
    { at: 0.48, len: 0.1, freq: 784, vol: 0.045 },
    { at: 0.6, len: 0.38, freq: 1047, type: 'triangle' as const, vol: 0.06 },
  ] },
  unlock: { notes: [784, 988, 1175, 1568, 1976].map((f, i) => ({ at: i * 0.06, len: 0.18, freq: f, type: 'triangle' as const, vol: 0.05 })) },
}

export function playSE(name: SoundName) {
  if (!isSoundOn()) return
  const a = audio()
  if (!a) return
  const s = SOUNDS[name]
  try {
    s.notes.forEach(n => tone(a, n))
    s.noise?.forEach(n => noise(a, n.at, n.len, n.vol, n.lowpass))
  } catch {
    // 音が出せない環境では何もしない
  }
}
