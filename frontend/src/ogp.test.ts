/// <reference types="node" />
// vitest 5 から node の型が自動で入らなくなったので、node:fs などを使うテストはここで読み込む（#286）
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

// リンクを貼ったときのカード（#179）。SNS は相対URLの画像を読まないので、絶対URLで 1200×630 の画像を指す
describe('リンクのカード（OGP）', () => {
  const html = readFileSync(resolve(__dirname, '../index.html'), 'utf8')
  it('タイトル・説明・画像（絶対URL）・大きいカードがある', () => {
    expect(html).toMatch(/property="og:title" content="ポモスライム"/)
    expect(html).toMatch(/property="og:description" content="[^"]+"/)
    expect(html).toMatch(/property="og:image" content="https:\/\/[^"]+\/og\.png"/)
    expect(html).toMatch(/name="twitter:card" content="summary_large_image"/)
  })
  it('画像は 1200×630 の PNG', () => {
    const png = readFileSync(resolve(__dirname, '../public/og.png'))
    expect(png.subarray(1, 4).toString()).toBe('PNG')
    expect(png.readUInt32BE(16)).toBe(1200)
    expect(png.readUInt32BE(20)).toBe(630)
  })
})
