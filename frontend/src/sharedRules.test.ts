/// <reference types="node" />
// サーバー（Go）と画面（TS）が別々に持っている同じ決まりが、ずれていないかを見る（#331）。
// サーバーの Go のファイルを文字として読み、画面の値と比べる。片方だけ変えるとここで落ちる。
// 決まりを足したら、ここにも1つ足す。Go の書き方を変えて読めなくなったときも、ここで落ちる（黙って通らない）
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { UNLOCK_RULES } from './lib/unlocks'
import { FOCUS_UNIT_MIN, GROWTH_STAGE1, GROWTH_STAGE2, PET_WINDOW_MIN } from './lib/care'
import { DECAY_PER_MIN } from './lib/hunger'
import { GUESTS, GUEST_MINUTES } from './art/guests'
import { THEMES } from './components/RoomSettings'

const go = (name: string) => readFileSync(resolve(__dirname, '../../backend/model', name), 'utf8')
const front = (path: string) => readFileSync(resolve(__dirname, path), 'utf8')

/** 正規表現の1つめのかっこを返す。見つからなければ落とす */
function pick(src: string, re: RegExp, what: string): string {
  const m = src.match(re)
  if (!m) throw new Error(`${what} がサーバーのファイルから読めない（書き方が変わった？）`)
  return m[1]
}

/** `var name = []unlockRule{ ... }` の中身 */
function goBlock(src: string, name: string): string {
  return pick(src, new RegExp(`var ${name} = \\[\\]unlockRule\\{([\\s\\S]*?)\\n\\}`), name)
}

describe('サーバーと画面で同じ決まり（#331）', () => {
  const unlocksGo = go('unlocks.go')
  const careGo = go('care.go')

  it('解放の表（家具・着せ替え・テーマ）が同じ', () => {
    const idRows = (name: string, kind: string) =>
      [...goBlock(unlocksGo, name).matchAll(/\{At: (\d+), ID: (\d+), Name: "([^"]+)"\}/g)]
        .map(m => ({ at: Number(m[1]), kind, id: Number(m[2]), name: m[3] }))
    const keyRows = [...goBlock(unlocksGo, 'themeUnlocks').matchAll(/\{At: (\d+), Key: "([^"]+)", Name: "([^"]+)"\}/g)]
      .map(m => ({ at: Number(m[1]), kind: 'theme', key: m[2], name: m[3] }))
    const server = [...idRows('furnitureUnlocks', 'furniture'), ...idRows('outfitUnlocks', 'outfit'), ...keyRows]
    expect(server.length).toBeGreaterThan(0)
    expect(UNLOCK_RULES).toEqual(server)
  })

  it('部屋のテーマの一覧が同じ（サーバーは themeUnlocks の1か所だけ）', () => {
    const serverKeys = [...goBlock(unlocksGo, 'themeUnlocks').matchAll(/Key: "([^"]+)"/g)].map(m => m[1])
    expect(THEMES.map(t => t.id)).toEqual(serverKeys)
    expect(THEMES.map(t => t.label)).toEqual(UNLOCK_RULES.filter(r => r.kind === 'theme').map(r => r.name))
    // room.go にテーマの一覧をもう1つ書かない
    expect(go('room.go')).not.toMatch(/"forest"/)
  })

  it('集中の1回分と、育ちの境目が同じ', () => {
    const unit = Number(pick(careGo, /const focusUnitMin = (\d+)/, 'focusUnitMin'))
    expect(FOCUS_UNIT_MIN).toBe(unit)
    expect(GROWTH_STAGE1).toBe(Number(pick(careGo, /growthStage1 = (\d+) \* focusUnitMin/, 'growthStage1')) * unit)
    expect(GROWTH_STAGE2).toBe(Number(pick(careGo, /growthStage2 = (\d+) \* focusUnitMin/, 'growthStage2')) * unit)
  })

  it('休憩中に触れ合える時間が同じ', () => {
    expect(PET_WINDOW_MIN).toBe(Number(pick(careGo, /petWindowMin = (\d+)/, 'petWindowMin')))
  })

  it('おなか・ごきげんの減る速さが同じ（デモの仮サーバーも）', () => {
    const hungerSec = Number(pick(go('slime.go'), /const effectiveHungerSQL = `[^`]*\/ (\d+)\)/, 'effectiveHungerSQL'))
    const moodSec = Number(pick(careGo, /const moodSQL = `[^`]*\/ (\d+)\)/, 'moodSQL'))
    expect(moodSec).toBe(hungerSec)
    expect(1 / DECAY_PER_MIN).toBeCloseTo(hungerSec / 60, 9)
    const demoMin = Number(pick(front('demo/mockServer.ts'), /const DECAY_MS = ([\d.]+) \* 60_000/, 'DECAY_MS'))
    expect(demoMin).toBeCloseTo(hungerSec / 60, 9)
  })

  it('おきゃくさんの一覧（並びも）と、来るまでの分が同じ', () => {
    const guestGo = go('guest.go')
    const list = pick(guestGo, /var Guests = \[\]string\{([^}]*)\}/, 'Guests')
    expect(GUESTS.map(g => g.id)).toEqual([...list.matchAll(/"([^"]+)"/g)].map(m => m[1]))
    const times = Number(pick(guestGo, /const GuestMinutes = (\d+) \* focusUnitMin/, 'GuestMinutes'))
    expect(GUEST_MINUTES).toBe(times * FOCUS_UNIT_MIN)
  })

  it('名前の入力の長さは、サーバーが受け取れる長さ以下', () => {
    const serverMax = Number(pick(go('name.go'), /const NameMaxRunes = (\d+)/, 'NameMaxRunes'))
    const input = pick(front('components/SlimeRoom.tsx'), /maxLength=\{(\d+)\}[\s\S]{0,80}aria-label="スライムの名前"/, '名前の maxLength')
    expect(Number(input)).toBeLessThanOrEqual(serverMax)
  })
})
