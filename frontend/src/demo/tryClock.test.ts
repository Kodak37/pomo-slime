import { describe, expect, it } from 'vitest'
import { createClock } from './tryClock'

describe('ためし用ページの時計（#184）', () => {
  it('速さを変えると、その時点から速く進む', () => {
    let real = 1000
    const c = createClock(() => real)
    real += 10
    expect(c.now()).toBe(1010)
    c.setSpeed(60)
    real += 10
    expect(c.now()).toBe(1010 + 600)
    c.setSpeed(1)
    real += 10
    expect(c.now()).toBe(1620)
  })

  it('先に進めると、その分だけ時計が進む', () => {
    let real = 0
    const c = createClock(() => real)
    c.jump(30 * 60_000)
    real += 5
    expect(c.now()).toBe(30 * 60_000 + 5)
  })
})
