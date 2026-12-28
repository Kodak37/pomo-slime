// ひと通りの流れの自動テスト（#202）。デモの仮データとためすパネルの時計（×60）を使い、
// 本物のブラウザで「集中を始める → 25分たつ → 休憩で話しかける → 休憩が終わる」を通す。
// 止まった画面のスクショでは、押したあとや時間がたったあとの動きを確かめられない（#182 の見落とし）ため。
//
// 使い方: デモをビルドして vite preview で開いてから `BASE_URL=http://localhost:4173 node e2e.mjs`
import fs from 'node:fs'
import { chromium } from 'playwright'

const base = process.env.BASE_URL ?? 'http://localhost:4173'
const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' })
// 初めての案内（#69）は出さない
await ctx.addInitScript(() => localStorage.setItem('pomo-slime:onboarded', '1'))
const page = await ctx.newPage()
const pageErrors = []
page.on('pageerror', e => pageErrors.push(e.message))

async function step(name, fn) {
  process.stdout.write(`- ${name} … `)
  await fn()
  console.log('OK')
}
const startButton = () => page.getByRole('button', { name: /はじめる/ }).first()

let failed = false
try {
  // ムキムキの姿で、今日2回集中したところから始める（あと1回でおきゃくさんが来る）
  await page.goto(`${base}/?try=1&form=muscle&today=2`, { waitUntil: 'networkidle' })

  await step('ホームが開く', () => startButton().waitFor())

  await step('ためすパネルで時間を60倍にする', async () => {
    await page.locator('.try-fab').click()
    await page.getByRole('button', { name: '×60' }).click()
    await page.getByRole('button', { name: '閉じる' }).click()
  })

  await step('集中を始めると、タブの名前に残り時間が出る', async () => {
    await startButton().click()
    await page.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
  })

  await step('25分（60倍で25秒）たつと休憩になる', () =>
    page.waitForFunction(() => document.title.includes('休憩'), null, { timeout: 60_000 }))

  await step('休憩中は「話しかける」が出る', () =>
    page.getByRole('button', { name: '話しかける' }).waitFor({ timeout: 10_000 }))

  await step('今日3回目なので、おきゃくさんが来る', () =>
    page.locator('.guest').first().waitFor({ timeout: 10_000 }))

  await step('話しかけても、今の姿（ムキムキ）の絵のまま跳ねる（#182）', async () => {
    await page.getByRole('button', { name: '話しかける' }).click()
    const fig = page.locator('.slime-react [data-frame]').first()
    await fig.waitFor({ timeout: 5_000 })
    const bg = await fig.evaluate(el => getComputedStyle(el).backgroundImage)
    if (!bg.includes('form-muscle')) throw new Error(`反応中の絵が今の姿ではない: ${bg}`)
  })

  await step('休憩（60倍で5秒）が終わると、タイマーが止まる', () =>
    page.waitForFunction(() => document.title === 'ポモスライム', null, { timeout: 30_000 }))

  await step('画面のエラーが出ていない', async () => {
    if (pageErrors.length) throw new Error(pageErrors.join('\n'))
  })
} catch (e) {
  failed = true
  console.log('NG')
  console.error(e.message)
  fs.mkdirSync('e2e-result', { recursive: true })
  await page.screenshot({ path: 'e2e-result/failure.png', fullPage: true })
}
await browser.close()
process.exit(failed ? 1 : 0)
