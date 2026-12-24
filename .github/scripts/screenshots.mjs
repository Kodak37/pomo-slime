// デモモードのビルドを開いて、主要画面のスクリーンショットを撮る。
// 使い方: node screenshots.mjs <URL> <保存先フォルダ>
// 撮った画面の一覧を JSON で標準出力に出す（PRコメント作成で使う）。
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const [base, outDir] = process.argv.slice(2)
fs.mkdirSync(outDir, { recursive: true })

// 画面ごとの開き方。tab はヘッダーのタブボタンの文字の一部。
const SCREENS = [
  { id: 'login',    label: 'ログイン',     query: '?demo=logged-out' },
  { id: 'onboarding', label: '初めての案内', fresh: true },
  { id: 'work',     label: '作業タブ',     tab: '作業' },
  { id: 'slime',    label: 'スライムタブ', tab: 'スライム' },
  { id: 'log',      label: 'ログタブ',     tab: 'ログ' },
  { id: 'settings', label: '設定タブ',     tab: '設定', fullPage: true },
  { id: 'feed',     label: 'ごはんパネル', tab: 'スライム', click: 'ごはん' },
  { id: 'minigame', label: 'ミニゲーム',   tab: 'スライム', click: 'あそぶ' },
  { id: 'minigame-play', label: 'ミニゲーム（遊んでいるところ）', tab: 'スライム', click: ['あそぶ', 'はじめる'] },
  { id: 'grid',     label: '家具の配置（マス目）', tab: 'スライム', clickSelector: '[data-testid=furniture]' },
  { id: 'outfit',   label: '着せ替え',     tab: 'スライム', click: 'きせかえ' },
  // 部屋のテーマ（暖かい部屋は「スライムタブ」で撮れている）
  { id: 'theme-forest', label: 'テーマ: 夜の森',   query: '?theme=forest', tab: 'スライム' },
  { id: 'theme-ocean',  label: 'テーマ: 海辺',     query: '?theme=ocean',  tab: 'スライム' },
  { id: 'theme-sakura', label: 'テーマ: 桜の部屋', query: '?theme=sakura', tab: 'スライム' },
  { id: 'theme-night',  label: 'テーマ: 宇宙',     query: '?theme=night',  tab: 'スライム' },
  // タイマーを動かすと localStorage に残ってタブがロックされるので、必ず最後に撮る
  { id: 'running',  label: '作業中',       tab: '作業', click: 'スタート' },
]
const VIEWPORTS = [
  { id: 'desktop', width: 1280, height: 800 },
  { id: 'mobile',  width: 390,  height: 844 },
]

const browser = await chromium.launch()
const shots = []
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' })
  // 初めての案内（#69）は、案内そのものを撮る画面（fresh）以外では出さない
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('shot-fresh')) localStorage.setItem('pomo-slime:onboarded', '1')
  })
  for (const s of SCREENS) {
    const page = await ctx.newPage()
    if (s.fresh) {
      await page.addInitScript(() => {
        sessionStorage.setItem('shot-fresh', '1')
        localStorage.removeItem('pomo-slime:onboarded')
      })
    }
    const file = `${s.id}-${vp.id}.png`
    try {
      await page.goto(base + (s.query ?? ''), { waitUntil: 'networkidle' })
      await page.waitForTimeout(600)
      if (s.tab) {
        // 「ログ」は「ログアウト」にも当たるので、ボタン名の末尾で一致させる
        await page.getByRole('button', { name: new RegExp(s.tab + '$') }).first().click()
        await page.waitForTimeout(800)
      }
      if (s.clickSelector) {
        await page.locator(s.clickSelector).first().click()
        await page.waitForTimeout(400)
      }
      // click は1つのボタン名か、順に押すボタン名の配列
      for (const name of [s.click ?? []].flat()) {
        await page.getByRole('button', { name }).first().click()
        await page.waitForTimeout(600)
      }
      // Webフォントは使う文字の範囲ごとに後から読み込まれる（日本語フォントは特に分割が細かい）。
      // 画面の文字が全部そろうまで待ってから撮る
      await page.waitForLoadState('networkidle')
      await page.evaluate(async () => {
        const text = document.body.innerText
        await Promise.all([...document.fonts].map(f => f.family).filter((v, i, a) => a.indexOf(v) === i)
          .map(fam => document.fonts.load(`16px "${fam.replace(/"/g, "")}"`, text).catch(() => null)))
        await document.fonts.ready
      })
      await page.waitForTimeout(300)
      await page.screenshot({ path: path.join(outDir, file), fullPage: !!s.fullPage })
      shots.push({ id: s.id, label: s.label, viewport: vp.id, file })
    } catch (e) {
      console.error(`撮影失敗: ${s.id} (${vp.id}): ${e.message}`)
    }
    await page.close()
  }
  await ctx.close()
}
await browser.close()
console.log(JSON.stringify(shots))
