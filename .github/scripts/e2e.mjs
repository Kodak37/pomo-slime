// ひと通りの流れの自動テスト（#202）。デモの仮データとためすパネルの時計（×60）を使い、
// 本物のブラウザで「集中を始める → 25分たつ → 休憩で話しかける → 休憩が終わる」を通す。
// 止まった画面のスクショでは、押したあとや時間がたったあとの動きを確かめられない（#182 の見落とし）ため。
// そのあと同じページのまま、きせかえ・へや・ずかん・きろく・せっていを開いて閉じる（#206）。キーボードでの窓の開け閉めも見る（#230）。
// 最後に、同じブラウザの2つのタブで開いて、終わったときに片方で「数えられませんでした」が出ないかも見る（#239）。
// 「ずかんを開くと固まる」のような、押したあとにしか出ない不具合をマージ前に見つけるため。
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
// 2つのタブで開いたときの確かめ（#239）で使う
const tabs = { ctx: null, pages: [] }
try {
  // ムキムキの姿で、今日2回集中したところから始める（あと1回でおきゃくさんが来る）
  await page.goto(`${base}/?try=1&form=muscle&today=2`, { waitUntil: 'networkidle' })

  await step('ホームが開く', () => startButton().waitFor())

  await step('ためすパネルで時間を60倍にする', async () => {
    await page.locator('.try-fab').click()
    await page.getByRole('button', { name: '×60' }).click()
    await page.getByRole('button', { name: '閉じる' }).click()
  })

  // きろくの「今日」の完了回数を、集中の前に見ておく（#207）
  const todayDone = async () => {
    await page.locator('.app-tab', { hasText: 'きろく' }).click()
    await page.getByRole('img', { name: /直近12週間/ }).waitFor({ timeout: 10_000 })
    await page.getByRole('button', { name: '今日', exact: true }).click()
    const text = await page.locator('.pixel-box', { hasText: 'サマリー' }).innerText()
    const m = text.match(/完了\s*(\d+)回/)
    if (!m) throw new Error(`サマリーに今日の回数が出ていない: ${text}`)
    return Number(m[1])
  }
  let doneBefore = 0
  await step('集中の前に、きろくの今日の完了回数を見ておく', async () => {
    doneBefore = await todayDone()
    await page.locator('.app-tab', { hasText: 'ホーム' }).click()
    await startButton().waitFor({ timeout: 5_000 })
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

  // ── ここから、ほかの画面（#206） ──
  const dock = page.locator('.room-dock')
  const dialog = name => page.getByRole('dialog', { name })
  const closeDialog = async name => {
    await dialog(name).getByRole('button', { name: /とじる/ }).click()
    await dialog(name).waitFor({ state: 'detached', timeout: 5_000 })
  }
  // からだの色は、絵（data-frame のある層）にかかる CSS filter（hue-rotate）で決まる
  const bodyFilter = loc => loc.first().evaluate(el => getComputedStyle(el).filter)
  const homeSlime = page.locator('.slime-bubble ~ div [data-frame]')

  let pickedFilter = ''
  await step('「きせかえ」で、からだの色を1つ選ぶと、プレビューのスライムの色が変わる', async () => {
    await dock.getByRole('button', { name: /きせかえ/ }).click()
    const wd = dialog('きせかえとへや')
    await wd.waitFor({ timeout: 10_000 })
    const preview = wd.locator('.wd-slime [data-frame]')
    // いま着ている色が読み込まれる（選んでいるカードが決まる）まで待つ
    await wd.locator('.wd-card.is-on').first().waitFor({ timeout: 5_000 })
    const before = await bodyFilter(preview)
    // 選べる（解放ずみの）色のうち、いま選んでいないもの
    await wd.locator('.wd-card:not(.is-locked)[aria-selected="false"]').first().click()
    await page.waitForFunction(
      ([sel, b]) => { const el = document.querySelector(sel); return !!el && getComputedStyle(el).filter !== b },
      ['.wd-slime [data-frame]', before], { timeout: 5_000 })
    pickedFilter = await bodyFilter(preview)
  })

  await step('「これにする」で決めて閉じると、ホームのスライムもその色になる', async () => {
    const wd = dialog('きせかえとへや')
    await wd.getByRole('button', { name: 'これにする' }).click()
    // 決めたあとは、もう変える分がないので押せなくなる
    await page.waitForFunction(() => document.querySelector('.wd-decide')?.disabled === true, null, { timeout: 5_000 })
    await closeDialog('きせかえとへや')
    await page.waitForFunction(
      ([sel, f]) => { const el = document.querySelector(sel); return !!el && getComputedStyle(el).filter === f },
      ['.slime-bubble ~ div [data-frame]', pickedFilter], { timeout: 5_000 })
      .catch(async () => { throw new Error(`ホームのスライムの色が変わっていない: ${await bodyFilter(homeSlime)}（選んだ色: ${pickedFilter}）`) })
  })

  await step('「へや」を開くと部屋のテーマが並び、閉じられる', async () => {
    await dock.getByRole('button', { name: /へや/ }).click()
    const wd = dialog('きせかえとへや')
    await wd.getByRole('tab', { name: 'へや', selected: true }).waitFor({ timeout: 10_000 })
    await wd.getByRole('listbox', { name: '部屋のテーマ' }).getByRole('option').first().waitFor({ timeout: 5_000 })
    await closeDialog('きせかえとへや')
  })

  await step('「ずかん」を開くと、見つけた姿（ムキムキ）が並び、閉じられる', async () => {
    await dock.getByRole('button', { name: /ずかん/ }).click()
    const book = dialog('スライムずかん')
    await book.waitFor({ timeout: 10_000 })
    await book.locator('.book-card:not(.is-unknown) .book-name', { hasText: 'ムキムキ' }).waitFor({ timeout: 5_000 })
    await closeDialog('スライムずかん')
  })

  // キーボードだけで使う人のため（#230）: 開いたら窓の中にフォーカスが入り、Tab で後ろの画面に抜けず、
  // Escape で閉じると、開いたボタンにフォーカスが戻る
  for (const [button, name] of [['ずかん', 'スライムずかん'], ['きせかえ', 'きせかえとへや']]) {
    await step(`キーボードで「${button}」を開くと、フォーカスが窓の中にとどまり、Escape で閉じると開いたボタンに戻る（#230）`, async () => {
      const opener = dock.getByRole('button', { name: new RegExp(button) })
      await opener.focus()
      await page.keyboard.press('Enter')
      await dialog(name).waitFor({ timeout: 10_000 })
      const inside = () => page.evaluate(n => !!document.activeElement?.closest(`[role=dialog][aria-label="${n}"]`), name)
      await page.waitForFunction(n => !!document.activeElement?.closest(`[role=dialog][aria-label="${n}"]`), name, { timeout: 5_000 })
      for (const key of ['Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab', 'Shift+Tab']) {
        await page.keyboard.press(key)
        if (!await inside()) throw new Error(`${key} でフォーカスが窓の外に出た`)
      }
      await page.keyboard.press('Escape')
      await dialog(name).waitFor({ state: 'detached', timeout: 5_000 })
      if (!await opener.evaluate(el => el === document.activeElement)) throw new Error('閉じたあと、フォーカスが開いたボタンに戻っていない')
    })
  }

  await step('「きろく」タブで、今日の完了回数が集中の前より1回増えている（#207）', async () => {
    // 記録は集中を終えたときに足されるので、開き直したきろくに出ているはず
    const after = await todayDone()
    if (after !== doneBefore + 1) throw new Error(`今日の完了回数が ${doneBefore}回 → ${after}回（1回増えるはず）`)
  })

  await step('「せってい」タブが開き、「ホームへ」でホームにもどれる', async () => {
    await page.locator('.app-tab', { hasText: 'せってい' }).click()
    await page.getByRole('button', { name: 'ホームへ' }).click()
    await startButton().waitFor({ timeout: 5_000 })
  })

  // 開いたときの読み込みが失敗したとき（#213）。仮サーバーは自動の送り直し（約30秒）が全部失敗するまで落とし、
  // そのあとは通す。設定（/api/config）とスライム（/api/slime）の両方を、別のページで同時に確かめる
  await step('最初の読み込みが失敗しても、「もう一度」でホームが開く（#213）', async () => {
    await Promise.all(['config', 'slime'].map(async what => {
      const p = await ctx.newPage()
      p.on('pageerror', e => pageErrors.push(`${what}: ${e.message}`))
      await p.goto(`${base}/?fail=${what}`)
      const retry = p.getByRole('button', { name: 'もう一度' })
      try {
        await retry.waitFor({ timeout: 60_000 })
      } catch {
        throw new Error(`?fail=${what}: 「もう一度」が出ない`)
      }
      await retry.click()
      await p.getByRole('button', { name: /はじめる/ }).first().waitFor({ timeout: 10_000 })
      await p.close()
    }))
  })

  // 同じブラウザの2つのタブで開いているとき（#239）。以前は両方のタブが「終わった」を送り、
  // 2つ目が「開始が記録されていないため、今回は数えられませんでした」になっていた。
  // 仮サーバーは「始めた」印を localStorage で共有し、本物と同じく2つ目の「終わった」を断る。
  // 時間は Playwright の時計で、2つのタブを同時に25分進める
  await step('2つのタブで開いて、片方で始めると、もう片方も動き出す（#239）', async () => {
    tabs.ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' })
    await tabs.ctx.addInitScript(() => {
      localStorage.setItem('pomo-slime:onboarded', '1')
      // 出たお知らせを全部覚えておく（3秒で消えるので）
      window.__notes = []
      new MutationObserver(() => {
        const t = document.querySelector('[role=status]')?.textContent
        if (t && window.__notes.at(-1) !== t) window.__notes.push(t)
      }).observe(document, { subtree: true, childList: true, characterData: true })
    })
    await tabs.ctx.clock.install()
    tabs.pages = [await tabs.ctx.newPage(), await tabs.ctx.newPage()]
    for (const [i, p] of tabs.pages.entries()) {
      p.on('pageerror', e => pageErrors.push(`タブ${i + 1}: ${e.message}`))
      await p.goto(`${base}/`, { waitUntil: 'networkidle' })
      await p.getByRole('button', { name: /はじめる/ }).first().waitFor({ timeout: 10_000 })
    }
    const [a, b] = tabs.pages
    await a.getByRole('button', { name: /はじめる/ }).first().click()
    await a.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
    await b.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
      .catch(() => { throw new Error('片方で始めても、もう片方のタイマーが動き出さない') })
    await b.getByRole('button', { name: /一時停止/ }).first().waitFor({ timeout: 5_000 })
  })

  await step('25分たつと、両方のタブに結果が出て、「数えられませんでした」は出ない（#239）', async () => {
    await tabs.ctx.clock.fastForward('25:00')
    for (const [i, p] of tabs.pages.entries()) {
      await p.waitForFunction(() => document.title.includes('休憩'), null, { timeout: 10_000 })
        .catch(() => { throw new Error(`タブ${i + 1}が休憩にならない`) })
      // 仮データは今日2回から始まる
      await p.getByLabel('今日 3 回完了').waitFor({ timeout: 30_000 })
        .catch(() => { throw new Error(`タブ${i + 1}の今日の回数が増えていない`) })
    }
    // 送り直し（断られたあとの取り直し）まで待ってから、出たお知らせを見る
    await tabs.pages[0].waitForTimeout(3_000)
    for (const [i, p] of tabs.pages.entries()) {
      const notes = await p.evaluate(() => window.__notes)
      if (notes.some(n => n.includes('数えられませんでした'))) throw new Error(`タブ${i + 1}に「数えられませんでした」が出た: ${notes.join(' / ')}`)
      if (!notes.some(n => /ごはん|おなかいっぱい|元気になった/.test(n))) throw new Error(`タブ${i + 1}に終わったときのお知らせが出ていない: ${notes.join(' / ')}`)
    }
    await tabs.ctx.close()
  })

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
