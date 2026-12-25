import { describe, expect, it } from 'vitest'
import { cheekColorFilter, hexToHue, slimeColorFilter, starColorFilter } from './slimeColor'

describe('スライムの色', () => {
  it('色相を求める', () => {
    expect(hexToHue('#ff0000')).toBe(0)
    expect(hexToHue('#00ff00')).toBe(120)
    expect(hexToHue('#0000ff')).toBe(240)
  })
  it('GIF の元の色（Hue 200°）との差だけ回す', () => {
    expect(slimeColorFilter('#00aaff')).toBe('hue-rotate(0deg)')
    expect(slimeColorFilter('#ff0000')).toBe('hue-rotate(-200deg)')
  })
  it('グレーは彩度も落とす', () => {
    expect(slimeColorFilter('#94a3b8')).toContain('saturate(0.25)')
  })
})

describe('starColorFilter（#121）', () => {
  it('空ならもとのきいろのまま（filter なし）', () => {
    expect(starColorFilter('')).toBeUndefined()
  })
  it('星はきいろ（50°）から回す', () => {
    expect(starColorFilter('#ff0000')).toBe('hue-rotate(-50deg)')
  })
})

describe('cheekColorFilter（#130）', () => {
  it('星がもとのままなら、ほっぺももとのピンクのまま', () => {
    expect(cheekColorFilter('')).toBeUndefined()
  })
  it('星の色を変えたら、ほっぺも同じ色相に回す（ピンク310°から）', () => {
    expect(cheekColorFilter('#ff0000')).toBe('hue-rotate(-310deg) saturate(1.6)')
  })
})
