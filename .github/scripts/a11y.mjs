// 画面のアクセシビリティを機械で確かめる（#283）。デモのビルドを本物のブラウザで開き、
// axe-core（無料のオープンソースの検査道具）で主な画面を1つずつ調べる。
// 文字と背景の明るさの差（コントラスト）・ボタンや絵の名前・見出しの順番などは、目で見ても気づきにくく、
// これからの変更で崩れても気づけないため。
//
// 重さが serious・critical のもの、または区切りの規則（FAIL_RULES、#287）が1件でもあれば落とす。ほかの moderate 以下はログに出すだけ。
// ドット調の見た目を変えずに直せない規則は、DISABLED に理由を書いて外す（理由は Issue #283 にも書く）。
//
// 使い方: デモをビルドして vite preview で開いてから `BASE_URL=http://localhost:4173 node a11y.mjs`
import fs from 'node:fs'
import { chromium } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'

const base = process.env.BASE_URL ?? 'http://localhost:4173'
// e2e.mjs と同じ「水曜日の12時（日本時間）」から始める（#270）。時刻で変わる言葉があっても毎回同じ画面になる
const START = '2026-12-16T12:00:00+09:00'
// WCAG 2.1 の A・AA（ふつう目標にされる水準）と、axe のおすすめ（best-practice）を見る
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']
// 外す規則と、その理由。外すときは Issue #283 にも理由を書く
const DISABLED = {}
const FAIL_IMPACTS = ['serious', 'critical']
// 重さが moderate でも落とす規則。区切り（main・nav など）が無いと、読み上げで「主な中身へ飛ぶ」ができない（#287）
const FAIL_RULES = ['landmark-one-main', 'region', 'landmark-unique']
const isFail = v => FAIL_IMPACTS.includes(v.impact) || FAIL_RULES.includes(v.id)

const browser = await chromium.launch()
const newPage = async ({ onboarded = true } = {}) => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' })
  await c.clock.install({ time: START })
  if (onboarded) await c.addInitScript(() => localStorage.setItem('pomo-slime:onboarded', '1'))
  return c.newPage()
}
const startButton = p => p.getByRole('button', { name: /はじめる/ }).first()
const dialog = (p, name) => p.getByRole('dialog', { name })

// 画面ごとの開き方。open はその画面になるまで進めて、調べる準備ができたら返る
const SCREENS = [
  { name: 'ログイン画面', query: '?demo=logged-out', open: p => p.getByRole('button', { name: 'Googleでログイン' }).waitFor() },
  { name: '使い方', onboarded: false, open: p => dialog(p, 'ポモスライムの使い方').waitFor() },
  { name: 'ホーム', open: p => startButton(p).waitFor() },
  { name: '集中中', open: async p => {
    await startButton(p).click()
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
  } },
  { name: '休憩中（話しかける）', query: '?pet=1', open: async p => {
    await p.getByRole('button', { name: '話しかける' }).click()
    await p.locator('.slime-react').first().waitFor({ timeout: 5_000 })
  } },
  { name: 'ずかん', open: async p => {
    await p.locator('.room-dock').getByRole('button', { name: /ずかん/ }).click()
    await dialog(p, 'スライムずかん').waitFor({ timeout: 10_000 })
  } },
  { name: 'きせかえとへや', open: async p => {
    await p.locator('.room-dock').getByRole('button', { name: /きせかえ/ }).click()
    await dialog(p, 'きせかえとへや').locator('.wd-card.is-on').first().waitFor({ timeout: 10_000 })
  } },
  { name: 'きろく', open: async p => {
    await p.locator('.app-tab', { hasText: 'きろく' }).click()
    await p.getByRole('img', { name: /直近12週間/ }).waitFor({ timeout: 10_000 })
  } },
  { name: 'せってい', open: async p => {
    await p.locator('.app-tab', { hasText: 'せってい' }).click()
    await p.getByRole('button', { name: 'ホームへ' }).waitFor({ timeout: 10_000 })
  } },
  // ホームまで行かない画面（#307）。仮サーバーの ?fail=slime は、開いたときの読み込みを自動の送り直し（約30秒）が全部終わるまで落とす
  { name: '読み込み中（送り直している間）', query: '?fail=slime', noHome: true, open: p => p.locator('.load-sub').waitFor({ timeout: 10_000 }) },
  { name: '読み込みに失敗した画面', query: '?fail=slime', noHome: true, open: p => p.getByRole('button', { name: 'もう一度' }).waitFor({ timeout: 60_000 }) },
  // ?crash=1 はデモで描画をわざと失敗させる（#150）
  { name: '表示に失敗した画面', query: '?crash=1', noHome: true, open: p => p.getByRole('button', { name: '読み込みなおす' }).waitFor({ timeout: 10_000 }) },
]

const failures = []
let total = 0
fs.mkdirSync('a11y-result', { recursive: true })
for (const s of SCREENS) {
  const page = await newPage({ onboarded: s.onboarded ?? true })
  try {
    await page.goto(`${base}/${s.query ?? ''}`, { waitUntil: 'networkidle' })
    if (s.name !== 'ログイン画面' && s.name !== '使い方' && !s.noHome) await startButton(page).waitFor({ timeout: 10_000 })
    await s.open(page)
    // 出てくる動き（フェードなど）が終わってから調べる。途中だと色が薄く、コントラストを低く測ってしまう
    await page.waitForTimeout(800)
    const result = await new AxeBuilder({ page }).withTags(TAGS).disableRules(Object.keys(DISABLED)).analyze()
    const bad = result.violations.filter(isFail)
    const minor = result.violations.filter(v => !isFail(v))
    console.log(`\n## ${s.name}: 落とすもの ${bad.length}種類 / ほかの moderate 以下 ${minor.length}種類`)
    for (const v of [...bad, ...minor]) {
      console.log(`- [${v.impact}] ${v.id}: ${v.help}（${v.nodes.length}か所）`)
      for (const n of v.nodes.slice(0, 8)) {
        console.log(`    ${n.target.join(' ')}`)
        // コントラストは、測った色と比を出す（直すときに使う）
        const why = n.any?.[0]?.message ?? n.all?.[0]?.message ?? n.none?.[0]?.message
        if (why) console.log(`      ${why}`)
      }
    }
    if (bad.length) {
      failures.push(...bad.map(v => `${s.name}: ${v.id}（${v.nodes.length}か所）`))
      await page.screenshot({ path: `a11y-result/${s.name}.png`, fullPage: true }).catch(() => {})
    }
    total++
  } catch (e) {
    failures.push(`${s.name}: 画面を開けなかった（${e.message.split('\n')[0]}）`)
    await page.screenshot({ path: `a11y-result/${s.name}-open.png`, fullPage: true }).catch(() => {})
  }
  await page.context().close()
}
await browser.close()

console.log(`\n${total}画面を調べた。外している規則: ${Object.keys(DISABLED).length ? Object.entries(DISABLED).map(([k, v]) => `${k}（${v}）`).join(' / ') : 'なし'}`)
if (failures.length) {
  console.error(`\nserious・critical か区切りの問題が見つかった:\n${failures.map(f => `- ${f}`).join('\n')}`)
  process.exit(1)
}
console.log('serious・critical と区切りの問題は0件')
