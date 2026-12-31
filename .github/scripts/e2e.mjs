// ひと通りの流れの自動テスト（#202）。デモの仮データとためすパネルの時計（×60）を使い、
// 本物のブラウザで「集中を始める → 25分たつ → 休憩で話しかける → 休憩が終わる」を通す。
// 止まった画面のスクショでは、押したあとや時間がたったあとの動きを確かめられない（#182 の見落とし）ため。
// そのあと同じページのまま、きせかえ・へや・ずかん・きろく・せっていを開いて閉じる（#206）。キーボードでの窓の開け閉めも見る（#230）。
// 最後に、同じブラウザの2つのタブで開いて、終わったときに片方で「数えられませんでした」が出ないかも見る（#239）。
// ほかの端末（PCとスマホなど）で集中中のときに「はじめる」を押すと確かめる窓が出るか、始めなおされた側に理由が出るかも見る（#242）。
// スリープ明けでログインの合言葉が切れたまま終わったときに、取り直して数えられるかも見る（#256）。
// 端末に保存できないブラウザ（Cookie をブロック）でも、開いて集中と休憩が使えるかも見る（#347）。
// Android の Chrome でも、通知用の Service Worker が登録されて、そこから終わりの通知が出るかも見る（#350）。
// 「ずかんを開くと固まる」のような、押したあとにしか出ない不具合をマージ前に見つけるため。
//
// 本番と同じ CSP（読み込んでよい場所の決まり、backend/csp.txt）をデモのページに付けて開き、違反が1件でも出たら落とす（#273）。
//
// 使い方: デモをビルドして vite preview で開いてから `BASE_URL=http://localhost:4173 node e2e.mjs`
// （CSP のファイルは CSP_FILE で場所を変えられる。決めないときはリポジトリの backend/csp.txt）
import fs from 'node:fs'
import { chromium } from 'playwright'

const base = process.env.BASE_URL ?? 'http://localhost:4173'
// ブラウザの時計は、いつ動かしても同じ「平日の昼」から始める（#270）。
// ためすパネルの時計（×60）で25分すすめるので、前は夜23時35分すぎに動かすとアプリの中で日付が変わり、
// 「今日」の回数が数え直しになって落ちていた。時計は始めた時刻からふつうに進む（Playwright の clock.install）。
// E2E_START に時刻を入れると、その時刻から始められる（例: E2E_START=2026-12-16T23:50:00+09:00 で夜の動きを見る）
const START = process.env.E2E_START ?? '2026-12-16T12:00:00+09:00' // 水曜日の12時（日本時間）
// 本番の CSP（#273）。Supabase の場所はデモでは使わないので足さない（本番は backend/middleware.go が足す）
const cspFile = [process.env.CSP_FILE, new URL('../../backend/csp.txt', import.meta.url).pathname, '../backend/csp.txt']
  .find(f => f && fs.existsSync(f))
if (!cspFile) throw new Error('backend/csp.txt が見つからない（CSP_FILE で場所を教えてください）')
const CSP = fs.readFileSync(cspFile, 'utf8').split('\n').map(l => l.trim()).filter(Boolean).join('; ')
// CSP 違反（読み込みを止められた・決まりに合わないことをした）。最後に0件か確かめる
const cspViolations = []
const browser = await chromium.launch()
const newContext = async () => {
  const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' })
  await c.clock.install({ time: START })
  // vite preview はヘッダーを付けないので、ページ（HTML）の返事にだけ本番と同じ CSP を付ける
  await c.route('**/*', async route => {
    if (route.request().resourceType() !== 'document') return route.fallback()
    const res = await route.fetch()
    await route.fulfill({ response: res, headers: { ...res.headers(), 'content-security-policy': CSP } })
  })
  // 違反はブラウザのコンソールと securitypolicyviolation の両方で拾う
  await c.addInitScript(() => document.addEventListener('securitypolicyviolation', e =>
    console.error(`CSP違反: ${e.violatedDirective} ${e.blockedURI || '(ページの中)'}`)))
  c.on('console', m => {
    if (m.type() === 'error' && /Content Security Policy|Refused to|CSP違反/.test(m.text())) cspViolations.push(m.text())
  })
  return c
}
const ctx = await newContext()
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
// ほかの端末で集中しているときの確かめ（#242）で使う
const other = { ctx: null, page: null }
try {
  // ムキムキの姿で、今日2回（50分）集中したところから始める（あと25分でおきゃくさんが来る、#265）
  const first = await page.goto(`${base}/?try=1&form=muscle&today=2`, { waitUntil: 'networkidle' })

  await step('ホームが開く', () => startButton().waitFor())

  await step('本番と同じ CSP が付いて、フォントも読み込める（#273）', async () => {
    const got = first?.headers()['content-security-policy']
    if (got !== CSP) throw new Error(`CSP が付いていない: ${got}`)
    // Google Fonts の文字が止められずに読み込めている
    // 3つの文字の形がどれも読み込まれる（index.html の <link> から、#296）
    await page.waitForFunction(() => ['Noto Sans JP', 'Press Start 2P', 'DotGothic16'].every(n => [...document.fonts].some(f => f.family.replace(/["']/g, '') === n && f.status === 'loaded')), null, { timeout: 15_000 })
    // 違反を拾うしくみが動いているかも見る: 許していないサイトの絵を置くと止められ、1件拾える。確かめたら数から外す
    await page.evaluate(() => { const i = document.createElement('img'); i.id = 'csp-probe'; i.src = 'https://example.com/csp-probe.png'; document.body.append(i) })
    const deadline = Date.now() + 5_000
    while (!cspViolations.some(v => v.includes('example.com')) && Date.now() < deadline) await page.waitForTimeout(100)
    if (!cspViolations.some(v => v.includes('example.com'))) throw new Error(`許していない絵が止められなかった（または拾えなかった）: ${cspViolations.join(' / ')}`)
    await page.evaluate(() => document.getElementById('csp-probe')?.remove())
    cspViolations.length = 0
  })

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

  await step('今日の集中が75分になったので、おきゃくさんが来る', () =>
    page.locator('.guest').first().waitFor({ timeout: 10_000 }))

  await step('話しかけても、今の姿（ムキムキ）の絵のまま跳ねる（#182）', async () => {
    await page.getByRole('button', { name: '話しかける' }).click()
    const fig = page.locator('.slime-react [data-frame]').first()
    await fig.waitFor({ timeout: 5_000 })
    const bg = await fig.evaluate(el => getComputedStyle(el).backgroundImage)
    if (!bg.includes('form-muscle')) throw new Error(`反応中の絵が今の姿ではない: ${bg}`)
  })

  await step('話しかけた反応は、時間がたつと消えて、ふきだしが今の姿のひとことにもどる（#293）', async () => {
    const bubble = page.locator('.slime-bubble:not(.guest-bubble)').first()
    const during = await bubble.innerText()
    await page.locator('.slime-react').first().waitFor({ state: 'detached', timeout: 10_000 })
    const after = await bubble.innerText()
    if (!after || after === during) throw new Error(`反応が消えたのに、ふきだしが話しかけたひとことのまま: ${after}`)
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

  // 「今週」は12週間の記録マスと同じ月曜はじまり（#253）。前は直近7日間で、マスの今週の列と合わなかった
  await step('「今週」の完了回数が、12週間の記録マスの今週の列の合計と同じ（#253）', async () => {
    await page.getByRole('button', { name: '今週', exact: true }).click()
    const text = await page.locator('.pixel-box', { hasText: 'サマリー' }).innerText()
    const week = Number(text.match(/完了\s*(\d+)回/)?.[1] ?? NaN)
    const titles = await page.locator('.heatmap-col').last().locator('.heat-cell').evaluateAll(els => els.map(e => e.getAttribute('title') ?? ''))
    const col = titles.reduce((s, t) => s + Number(t.match(/(\d+)回$/)?.[1] ?? 0), 0)
    if (week !== col) throw new Error(`今週の完了 ${week}回、マスの今週の列は ${col}回`)
  })

  // 記録が1000回より多くても「全期間」が止まらない（#253）。仮サーバーは ?older= の数だけ、一覧に入らない古い記録があることにする
  await step('記録が1000回より多くても、「全期間」の完了回数は全部を数える（#253）', async () => {
    const p = await ctx.newPage()
    p.on('pageerror', e => pageErrors.push(`older: ${e.message}`))
    await p.goto(`${base}/?older=1200`)
    await p.locator('.app-tab', { hasText: 'きろく' }).click()
    await p.getByRole('img', { name: /直近12週間/ }).waitFor({ timeout: 10_000 })
    await p.getByRole('button', { name: '全期間', exact: true }).click()
    const summary = p.locator('.pixel-box', { hasText: 'サマリー' })
    await summary.getByText('1226回', { exact: true }).waitFor({ timeout: 5_000 }).catch(async () => {
      throw new Error(`全期間の完了が 1226回（一覧26回＋古い1200回）になっていない: ${await summary.innerText()}`)
    })
    await p.getByText(/新しい\d+回ぶんで数えています/).first().waitFor({ timeout: 5_000 })
    await p.close()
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
      // 開いたときに「もう一度」へフォーカスが来ていて、キーボードですぐ押せるか（#307）
      if (!await retry.evaluate(b => b === document.activeElement)) throw new Error(`?fail=${what}: 「もう一度」にフォーカスが来ていない`)
      await retry.click()
      await p.getByRole('button', { name: /はじめる/ }).first().waitFor({ timeout: 10_000 })
      await p.close()
    }))
  })

  // 画面の表示に失敗したとき（#150）。?crash=1 はデモで描画をわざと失敗させる。
  // 「読み込みなおす」にフォーカスが来ていて、キーボードですぐ押せるか（#307）
  await step('表示に失敗した画面で「読み込みなおす」にフォーカスが来る（#307）', async () => {
    const p = await ctx.newPage()
    await p.goto(`${base}/?crash=1`)
    const reload = p.getByRole('button', { name: '読み込みなおす' })
    await reload.waitFor({ timeout: 10_000 })
    if (!await reload.evaluate(b => b === document.activeElement)) throw new Error('「読み込みなおす」にフォーカスが来ていない')
    if (await p.locator('main').count() !== 1) throw new Error('「主な中身」（main）が1つではない')
    await p.close()
  })

  // 同じブラウザの2つのタブで開いているとき（#239）。以前は両方のタブが「終わった」を送り、
  // 2つ目が「開始が記録されていないため、今回は数えられませんでした」になっていた。
  // 仮サーバーは「始めた」印を localStorage で共有し、本物と同じく2つ目の「終わった」を断る。
  // 時間は Playwright の時計で、2つのタブを同時に25分進める
  await step('2つのタブで開いて、片方で始めると、もう片方も動き出す（#239）', async () => {
    tabs.ctx = await newContext()
    await tabs.ctx.addInitScript(() => {
      localStorage.setItem('pomo-slime:onboarded', '1')
      // 出たお知らせを全部覚えておく（3秒で消えるので）
      window.__notes = []
      new MutationObserver(() => {
        const t = document.querySelector('[role=status]')?.textContent
        if (t && window.__notes.at(-1) !== t) window.__notes.push(t)
      }).observe(document, { subtree: true, childList: true, characterData: true })
    })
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

  // ほかの端末で集中しているとき（#242）。以前はスマホで「はじめる」を押すとサーバーの開始が上書きされ、
  // PC の回は終わっても「まだ時間が経っていないため、今回は数えられませんでした」になっていた。
  // ?other=10 で「ほかの端末が10分前に25分の集中を始めた」状態から開く
  const otherStart = () => other.page.getByRole('button', { name: /はじめる/ }).first()
  const confirmBox = () => other.page.getByRole('dialog', { name: 'ほかの画面で集中しています' })
  const working = () => other.page.evaluate(() => document.title.includes('作業'))
  await step('ほかの端末で集中中に「はじめる」を押すと確かめる窓が出て、「いいえ」なら始まらない（#242）', async () => {
    other.ctx = await newContext()
    await other.ctx.addInitScript(() => {
      localStorage.setItem('pomo-slime:onboarded', '1')
      window.__notes = []
      new MutationObserver(() => {
        const t = document.querySelector('[role=status]')?.textContent
        if (t && window.__notes.at(-1) !== t) window.__notes.push(t)
      }).observe(document, { subtree: true, childList: true, characterData: true })
    })
    fs.mkdirSync('e2e-result', { recursive: true })
    other.page = await other.ctx.newPage()
    other.page.on('pageerror', e => pageErrors.push(`ほかの端末: ${e.message}`))
    await other.page.goto(`${base}/?try=1&other=10`, { waitUntil: 'networkidle' })
    await otherStart().click()
    await confirmBox().waitFor({ timeout: 5_000 }).catch(() => { throw new Error('ほかの端末で集中中なのに、確かめる窓が出ない') })
    await other.page.screenshot({ path: 'e2e-result/242-confirm.png' }).catch(() => {})
    await confirmBox().getByRole('button', { name: 'いいえ' }).click()
    await confirmBox().waitFor({ state: 'detached', timeout: 5_000 })
    if (await working()) throw new Error('「いいえ」を押したのに、集中が始まった')
  })

  await step('「はい、始めなおす」を押すと始まり、同じ端末での「リセット → はじめる」は確かめずに始まる（#242）', async () => {
    await otherStart().click()
    await confirmBox().getByRole('button', { name: 'はい、始めなおす' }).click()
    await other.page.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
    await other.page.getByRole('button', { name: /リセット/ }).first().click()
    // 開始の送信が届いてから押す（このブラウザで始めた回として覚えたあと）
    await other.page.waitForTimeout(500)
    await otherStart().click()
    await other.page.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
    if (await confirmBox().count()) throw new Error('同じ端末で始めなおしただけなのに、確かめる窓が出た')
  })

  await step('こちらで集中中に、ほかの端末で始めなおされると、終わったときに理由が分かるお知らせが出る（#242）', async () => {
    // こちらで始めて5分たったところで、ほかの端末が始めなおす（30秒の誤差より後にしないと、本物のサーバーでも数えられてしまう）
    await other.ctx.clock.fastForward('05:00')
    await other.page.locator('.try-fab').click()
    await other.page.getByRole('button', { name: 'ほかの端末で集中を始める' }).click()
    await other.page.getByRole('button', { name: '閉じる' }).click()
    await other.ctx.clock.fastForward('20:00')
    await other.page.waitForFunction(() => window.__notes.some(n => n.includes('ほかの画面で始めなおしたため')), null, { timeout: 30_000 })
      .catch(async () => { throw new Error(`理由の分かるお知らせが出ない: ${(await other.page.evaluate(() => window.__notes)).join(' / ')}`) })
    await other.page.screenshot({ path: 'e2e-result/242-notice.png' }).catch(() => {})
    await other.ctx.close()
  })

  // スリープから戻った直後に集中が終わったとき（#256）。ログインの合言葉（トークン）が切れたまま終わりを送ると 401 になり、
  // 以前は「ログインし直してください」でその回が数えられなかった。仮サーバーの ?fail=done-401 は、はじめのトークンで
  // 送った終わりだけを断る。取り直して送り直し、数えられるかを見る。?fail=done-401-always は本当にログインが切れたとき
  const authCase = async (fail) => {
    const c = await newContext()
    await c.addInitScript(() => {
      localStorage.setItem('pomo-slime:onboarded', '1')
      window.__notes = []
      new MutationObserver(() => {
        const t = document.querySelector('[role=status]')?.textContent
        if (t && window.__notes.at(-1) !== t) window.__notes.push(t)
      }).observe(document, { subtree: true, childList: true, characterData: true })
    })
    const p = await c.newPage()
    p.on('pageerror', e => pageErrors.push(`${fail}: ${e.message}`))
    await p.goto(`${base}/?fail=${fail}`, { waitUntil: 'networkidle' })
    await p.getByRole('button', { name: /はじめる/ }).first().click()
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
    await c.clock.fastForward('25:00')
    await p.waitForFunction(() => document.title.includes('休憩'), null, { timeout: 10_000 })
    return { c, p }
  }
  await step('終わりの送信がログイン切れ（401）で断られても、取り直して送り直し、その回が数えられる（#256）', async () => {
    const { c, p } = await authCase('done-401')
    // 仮データは今日2回から始まる
    await p.getByLabel('今日 3 回完了').waitFor({ timeout: 30_000 })
      .catch(async () => { throw new Error(`今日の回数が増えていない: ${(await p.evaluate(() => window.__notes)).join(' / ')}`) })
    const notes = await p.evaluate(() => window.__notes)
    if (notes.some(n => n.includes('ログインし直して'))) throw new Error(`取り直せたのに「ログインし直してください」が出た: ${notes.join(' / ')}`)
    await c.close()
  })
  await step('本当にログインが切れているときは、今までどおり「ログインし直してください」が出る（#256）', async () => {
    const { c, p } = await authCase('done-401-always')
    await p.waitForFunction(() => window.__notes.some(n => n.includes('ログインし直して')), null, { timeout: 30_000 })
      .catch(async () => { throw new Error(`「ログインし直してください」が出ない: ${(await p.evaluate(() => window.__notes)).join(' / ')}`) })
    await c.close()
  })

  // Android の Chrome（#316）。通知の許可は「許可」にできるのに、ページから new Notification を呼ぶと例外になる。
  // 以前はこの例外で終わりの処理が止まり、休憩にならず、その回も記録されなかった。
  // window.Notification を「作ると例外」にすりかえ、終わりの送信（POST /api/pomodoro/done）が何回出たかも数える
  // throws: false にすると、パソコンの Chrome のように作れる通知になる（出した通知と鳴らした音を数える）
  // sw: true にすると、通知用の Service Worker（/sw.js）を本当に登録させ、そこから出た通知も数える（#350）
  const androidCase = async (permission, throws = true, { sw = false } = {}) => {
    const c = await newContext()
    if (sw) await c.grantPermissions(['notifications'])
    await c.addInitScript(([perm, throwsOnNew]) => {
      localStorage.setItem('pomo-slime:onboarded', '1')
      window.__notified = []
      // Service Worker から出した通知を数える（本物の showNotification も呼ぶ）
      window.__swNotified = []
      if (window.ServiceWorkerRegistration) {
        const real = ServiceWorkerRegistration.prototype.showNotification
        ServiceWorkerRegistration.prototype.showNotification = function (title, options) {
          window.__swNotified.push(`${title}: ${options?.body ?? ''}`)
          return real.call(this, title, options).catch(() => {})
        }
      }
      class AndroidNotification {
        static permission = perm
        static requestPermission = async () => AndroidNotification.permission
        constructor(title, options) {
          if (throwsOnNew) throw new TypeError("Failed to construct 'Notification': Illegal constructor. Use ServiceWorkerRegistration.showNotification() instead.")
          window.__notified.push(`${title}: ${options?.body ?? ''}`)
        }
        close() {}
      }
      window.Notification = AndroidNotification
      // 終わりの音を数える。終わりの音は矩形波 660Hz から始まる3音で、効果音には同じ音がない。
      // 音の部品（AudioContext）は効果音と使い回すので、作られた数も別に数える（1つより増えたらおかしい、#319）
      window.__beeps = 0
      window.__contexts = 0
      const RealAudio = window.AudioContext
      window.AudioContext = class extends RealAudio {
        constructor(...a) { super(...a); window.__contexts++ }
        createOscillator() {
          const o = super.createOscillator()
          const start = o.start.bind(o)
          o.start = (...a) => { if (o.type === 'square' && o.frequency.value === 660) window.__beeps++; return start(...a) }
          return o
        }
      }
      // デモの仮サーバーは window.fetch を置きかえるので、置きかえたものを包んで終わりの送信を数える
      window.__doneCalls = 0
      let current = window.fetch
      Object.defineProperty(window, 'fetch', {
        configurable: true,
        get: () => current,
        set: f => {
          current = (input, init) => {
            const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url
            if ((init?.method ?? 'GET').toUpperCase() === 'POST' && url.includes('/api/pomodoro/done')) window.__doneCalls++
            return f(input, init)
          }
        },
      })
    }, [permission, throws])
    const p = await c.newPage()
    p.on('pageerror', e => pageErrors.push(`通知（${permission}・${throws ? '作れない' : '作れる'}${sw ? '・Service Worker' : ''}）: ${e.message}`))
    await p.goto(`${base}/${sw ? '?sw=1' : ''}`, { waitUntil: 'networkidle' })
    return { c, p }
  }
  await step('Android の Chrome でも、Service Worker が登録されて、25分の終わりと休憩の終わりに通知が出る（#350）', async () => {
    const { c, p } = await androidCase('granted', true, { sw: true })
    // 画面の読み込みのあとで /sw.js が登録され、動き出す
    await p.waitForFunction(async () => {
      const reg = await navigator.serviceWorker.getRegistration('/')
      return !!reg?.active && reg.active.scriptURL.endsWith('/sw.js') && reg.scope.endsWith('/')
    }, null, { timeout: 10_000 }).catch(() => { throw new Error('通知用の Service Worker（/sw.js）が登録されていない') })
    // せっていは「この端末では通知が出せません」ではなく、オンになっている
    await p.locator('.app-tab', { hasText: 'せってい' }).click()
    await p.getByText('✓ オン').waitFor({ timeout: 5_000 })
    if (await p.getByText('この端末では通知が出せません', { exact: false }).count()) throw new Error('Service Worker で出せるのに「通知が出せません」と出ている')
    await p.screenshot({ path: 'e2e-result/350-settings-sw.png' }).catch(() => {})
    await p.locator('.app-tab', { hasText: 'ホーム' }).click()
    await p.getByRole('button', { name: /はじめる/ }).first().click()
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
    await c.clock.fastForward('25:00')
    await p.waitForFunction(() => document.title.includes('休憩'), null, { timeout: 10_000 })
      .catch(async () => { throw new Error(`休憩にならない（タブの名前: ${await p.title()}）`) })
    await p.waitForFunction(() => window.__swNotified.includes('ポモスライム: おつかれさま！休憩タイムです'), null, { timeout: 5_000 })
      .catch(async () => { throw new Error(`25分の終わりの通知が Service Worker から出ていない: ${(await p.evaluate(() => window.__swNotified)).join(' / ')}`) })
    await c.clock.fastForward('05:00')
    await p.waitForFunction(() => window.__swNotified.includes('ポモスライム: 休憩おわり。次のポモドーロをはじめよう'), null, { timeout: 10_000 })
      .catch(async () => { throw new Error(`休憩の終わりの通知が Service Worker から出ていない: ${(await p.evaluate(() => window.__swNotified)).join(' / ')}`) })
    // new Notification では出していない（作ると例外になる端末なので）
    const direct = await p.evaluate(() => window.__notified)
    if (direct.length) throw new Error(`new Notification で出そうとした: ${direct.join(' / ')}`)
    await c.close()
  })
  await step('通知が作れない端末（Android の Chrome）で許可していても、25分たつと休憩になり、終わりの送信が1回出る（#316）', async () => {
    const { c, p } = await androidCase('granted')
    await p.getByRole('button', { name: /はじめる/ }).first().click()
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
    await p.evaluate(() => { window.__beeps = 0 })
    await c.clock.fastForward('25:00')
    await p.waitForFunction(() => document.title.includes('休憩'), null, { timeout: 10_000 })
      .catch(async () => { throw new Error(`休憩にならない（タブの名前: ${await p.title()}）`) })
    // 仮データは今日2回から始まる
    await p.getByLabel('今日 3 回完了').waitFor({ timeout: 10_000 })
      .catch(() => { throw new Error('今日の回数が増えていない（その回が記録されていない）') })
    await p.waitForTimeout(1_000)
    const calls = await p.evaluate(() => window.__doneCalls)
    if (calls !== 1) throw new Error(`終わりの送信が ${calls} 回出た（1回のはず）`)
    // 通知はあきらめても、音は鳴る
    if (!(await p.evaluate(() => window.__beeps))) throw new Error('終わりの音が鳴っていない')
    // 始めたときの効果音と終わりの音で、音の部品は1つだけ（鳴らすたびに作らない、#319）
    const contexts = await p.evaluate(() => window.__contexts)
    if (contexts !== 1) throw new Error(`音の部品（AudioContext）が ${contexts} 個作られた（1つのはず）`)
    // 一度失敗したので、せっていでは「この端末では通知が出せません」と出る
    await p.locator('.app-tab', { hasText: 'せってい' }).click()
    await p.getByText('この端末では通知が出せません', { exact: false }).waitFor({ timeout: 5_000 })
    await p.screenshot({ path: 'e2e-result/316-settings-granted.png' }).catch(() => {})
    await c.close()
  })
  await step('通知が作れない端末では、許可を聞く前から、せっていに「許可する」を出さず理由を書く（#316）', async () => {
    const { c, p } = await androidCase('default')
    await p.locator('.app-tab', { hasText: 'せってい' }).click()
    await p.getByText('この端末では通知が出せません', { exact: false }).waitFor({ timeout: 5_000 })
    if (await p.getByRole('button', { name: '許可する' }).count()) throw new Error('通知が出せない端末なのに「許可する」が出ている')
    await p.screenshot({ path: 'e2e-result/316-settings-default.png' }).catch(() => {})
    await c.close()
  })

  await step('通知が作れる端末（パソコンの Chrome）では、今までどおり終わりに通知が出て音が鳴る（#316）', async () => {
    const { c, p } = await androidCase('granted', false)
    await p.getByRole('button', { name: /はじめる/ }).first().click()
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
    await p.evaluate(() => { window.__beeps = 0 })
    await c.clock.fastForward('25:00')
    await p.waitForFunction(() => document.title.includes('休憩'), null, { timeout: 10_000 })
    const notified = await p.evaluate(() => window.__notified)
    if (!notified.includes('ポモスライム: おつかれさま！休憩タイムです')) throw new Error(`終わりの通知が出ていない: ${notified.join(' / ')}`)
    if (!(await p.evaluate(() => window.__beeps))) throw new Error('終わりの音が鳴っていない')
    await p.locator('.app-tab', { hasText: 'せってい' }).click()
    await p.getByText('✓ オン').waitFor({ timeout: 5_000 })
    await c.close()
  })

  // 端末に保存できないブラウザ（#347）。Chrome で「すべての Cookie をブロック」にすると、localStorage・sessionStorage に
  // 触れるだけで SecurityError になる。以前はこの例外で画面全体がエラーの画面になり、開けても はじめる で止まっていた。
  // 覚えておけないのは仕方ないので、ホームが開き、集中と休憩が使えることを見る
  await step('端末に保存できないブラウザでも、ホームが開き、25分たつと休憩になって、その回が数えられる（#347）', async () => {
    const c = await newContext()
    await c.addInitScript(() => {
      for (const name of ['localStorage', 'sessionStorage']) {
        Object.defineProperty(window, name, {
          configurable: true,
          get() { throw new DOMException(`Failed to read the '${name}' property from 'Window': Access is denied for this document.`, 'SecurityError') },
        })
      }
    })
    const p = await c.newPage()
    const errors = []
    p.on('pageerror', e => errors.push(e.message))
    await p.goto(`${base}/`, { waitUntil: 'networkidle' })
    // 保存できないので「見た」を覚えられず、初めての案内は毎回出る。とばしてホームへ
    const skip = p.getByRole('button', { name: 'とばす' })
    await skip.waitFor({ timeout: 10_000 })
      .catch(async () => { throw new Error(`初めての案内が出ない（アプリが開けていない）: ${(await p.locator('body').innerText()).slice(0, 200)} / ${errors.join(' / ')}`) })
    await skip.click()
    await p.getByRole('button', { name: /はじめる/ }).first().click()
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
      .catch(async () => { throw new Error(`はじめる で集中にならない（タブの名前: ${await p.title()}） / ${errors.join(' / ')}`) })
    await c.clock.fastForward('25:00')
    await p.waitForFunction(() => document.title.includes('休憩'), null, { timeout: 10_000 })
      .catch(async () => { throw new Error(`休憩にならない（タブの名前: ${await p.title()}） / ${errors.join(' / ')}`) })
    // 仮データは今日2回から始まる
    await p.getByLabel('今日 3 回完了').waitFor({ timeout: 10_000 })
      .catch(() => { throw new Error('今日の回数が増えていない（その回が記録されていない）') })
    // せっていで目標と音を変えても止まらない（覚えられないだけ）
    await p.locator('.app-tab', { hasText: 'せってい' }).click()
    await p.getByRole('button', { name: '1回ふやす' }).click()
    await p.getByRole('button', { name: '音を鳴らす', exact: false }).or(p.locator('.settings-switch[aria-pressed]')).first().click()
    await p.screenshot({ path: 'e2e-result/347-no-storage.png' }).catch(() => {})
    if (errors.length) throw new Error(`画面のエラー: ${errors.join(' / ')}`)
    await c.close()
  })

  await step('ふだんのブラウザでは、目標・音・進めているタイマーが、再読み込みしても今までどおり残る（#347）', async () => {
    const c = await newContext()
    await c.addInitScript(() => { if (!sessionStorage.getItem('e2e-347')) { sessionStorage.setItem('e2e-347', '1'); localStorage.setItem('pomo-slime:onboarded', '1') } })
    const p = await c.newPage()
    p.on('pageerror', e => pageErrors.push(`保存の残り（#347）: ${e.message}`))
    await p.goto(`${base}/`, { waitUntil: 'networkidle' })
    await p.locator('.app-tab', { hasText: 'せってい' }).click()
    await p.getByRole('button', { name: '1回ふやす' }).click()
    await p.getByText('5 回', { exact: true }).waitFor({ timeout: 5_000 })
    await p.locator('.settings-switch[aria-pressed]').click()
    await p.locator('.settings-switch[aria-pressed="false"]').waitFor({ timeout: 5_000 })
    await p.reload({ waitUntil: 'networkidle' })
    // 集中している間は ほかのタブに移れないので、目標と音は始める前に見る
    await p.locator('.app-tab', { hasText: 'せってい' }).click()
    await p.getByText('5 回', { exact: true }).waitFor({ timeout: 5_000 })
      .catch(() => { throw new Error('再読み込みで1日の目標が4回にもどった') })
    if (!(await p.locator('.settings-switch[aria-pressed="false"]').count())) throw new Error('再読み込みで音が ON にもどった')
    await p.screenshot({ path: 'e2e-result/347-kept-after-reload.png' }).catch(() => {})
    await p.locator('.app-tab', { hasText: 'ホーム' }).click()
    await p.getByRole('button', { name: /はじめる/ }).first().click()
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
    await p.reload({ waitUntil: 'networkidle' })
    // 進めているタイマーが続いている
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 10_000 })
      .catch(async () => { throw new Error(`再読み込みでタイマーの続きが消えた（タブの名前: ${await p.title()}）`) })
    await c.close()
  })

  // 同じブラウザで別のアカウントに入ったとき（#340）。以前は前の人のタイマーが続きから動き、ずかんにも前の人の姿が並んでいた。
  // デモの人（demo-user）とはちがう人が最後に入っていた端末にして開き、前の人の値が消えていることを見る。
  // 同じ人が入り直したときに残ることは、上の「再読み込みしても残る（#347）」で見ている
  await step('前に別の人が入っていた端末では、前の人のタイマーとずかんが残っていない（#340）', async () => {
    const c = await newContext()
    await c.addInitScript(() => {
      if (sessionStorage.getItem('e2e-340')) return
      sessionStorage.setItem('e2e-340', '1')
      localStorage.setItem('pomo-slime:onboarded', '1')
      localStorage.setItem('pomo-slime:owner', 'someone-else')
      localStorage.setItem('pomo-slime:timer', JSON.stringify({ phase: 'work', durationMin: 25, endAt: Date.now() + 20 * 60_000, seconds: 0 }))
      localStorage.setItem('pomo-slime:seen-forms', JSON.stringify(['nonbiri', 'zzz-prev-person']))
    })
    const p = await c.newPage()
    p.on('pageerror', e => pageErrors.push(`別の人（#340）: ${e.message}`))
    await p.goto(`${base}/`, { waitUntil: 'networkidle' })
    await p.getByRole('button', { name: /はじめる/ }).first().waitFor({ timeout: 10_000 })
    if ((await p.title()).includes('作業')) throw new Error('前の人のタイマーが続きから動いている')
    const left = await p.evaluate(() => ({
      owner: localStorage.getItem('pomo-slime:owner'),
      timer: localStorage.getItem('pomo-slime:timer'),
      seen: localStorage.getItem('pomo-slime:seen-forms') ?? '',
      onboarded: localStorage.getItem('pomo-slime:onboarded'),
    }))
    if (left.owner !== 'demo-user') throw new Error(`入った人が覚えられていない: ${left.owner}`)
    if (left.seen.includes('zzz-prev-person')) throw new Error('前の人のずかんが残っている')
    if (left.timer && JSON.parse(left.timer).endAt) throw new Error(`前の人のタイマーが残っている: ${left.timer}`)
    if (left.onboarded !== '1') throw new Error('端末の設定（初めての案内を見たか）まで消えた')
    // 入ったあとは自分の値として残る
    await p.getByRole('button', { name: /はじめる/ }).first().click()
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
    await p.reload({ waitUntil: 'networkidle' })
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 10_000 })
      .catch(async () => { throw new Error(`入り直したら自分のタイマーが消えた（タブの名前: ${await p.title()}）`) })
    await c.close()
  })

  await step('休憩のあと次の集中を始めると触れ合えず、すぐリセットすると休憩の残りでまた触れ合える（#328）', async () => {
    const c = await newContext()
    await c.addInitScript(() => localStorage.setItem('pomo-slime:onboarded', '1'))
    const p = await c.newPage()
    p.on('pageerror', e => pageErrors.push(`やめたあとの触れ合い（#328）: ${e.message}`))
    await p.goto(`${base}/`, { waitUntil: 'networkidle' })
    const talk = p.getByRole('button', { name: '話しかける' })
    const petStatus = () => p.evaluate(async () => (await fetch('/api/pet', { method: 'POST' })).status)
    await p.getByRole('button', { name: /はじめる/ }).first().click()
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
    await c.clock.fastForward('25:00')
    await p.waitForFunction(() => document.title.includes('休憩'), null, { timeout: 10_000 })
    // 休憩（5分）が終わっても、終えてから10分のうちは触れ合える
    await c.clock.fastForward('05:01')
    await p.waitForFunction(() => document.title === 'ポモスライム', null, { timeout: 10_000 })
    await talk.waitFor({ timeout: 5_000 }).catch(() => { throw new Error('休憩のあと「話しかける」が出ていない') })
    // 次の集中を始めると、サーバー（仮サーバー）も触れ合いを断る。別の端末から送られても同じ
    await p.getByRole('button', { name: /はじめる/ }).first().click()
    await p.waitForFunction(() => document.title.includes('作業'), null, { timeout: 5_000 })
    const during = await petStatus()
    if (during !== 409) throw new Error(`集中中の触れ合いが断られていない（${during}）`)
    // すぐやめると、開始の記録が消えて、また触れ合える
    await p.getByRole('button', { name: /リセット/ }).first().click()
    await talk.waitFor({ timeout: 5_000 }).catch(() => { throw new Error('リセットしたあと「話しかける」が出ない') })
    await talk.click()
    await p.locator('.slime-react').first().waitFor({ timeout: 5_000 })
      .catch(() => { throw new Error('リセットしたあと話しかけても反応しない（開始の記録が残っている）') })
    await p.screenshot({ path: 'e2e-result/328-pet-after-cancel.png' }).catch(() => {})
    await c.close()
  })

  await step('久しぶりに開くと「おかえり！」で跳ねて、しばらくすると消える（#106・#293）', async () => {
    const c = await newContext()
    await c.addInitScript(() => localStorage.setItem('pomo-slime:onboarded', '1'))
    const p = await c.newPage()
    p.on('pageerror', e => pageErrors.push(`おかえり（#293）: ${e.message}`))
    await p.goto(`${base}/?away=3`, { waitUntil: 'networkidle' })
    const bubble = p.locator('.slime-bubble:not(.guest-bubble)').first()
    await p.waitForFunction(() => document.querySelector('.slime-bubble:not(.guest-bubble)')?.textContent?.includes('おかえり'), null, { timeout: 10_000 })
      .catch(async () => { throw new Error(`「おかえり！」が出ない: ${await bubble.innerText().catch(() => '(ふきだしがない)')}`) })
    await p.locator('.slime-react').first().waitFor({ timeout: 5_000 })
    await p.locator('.slime-react').first().waitFor({ state: 'detached', timeout: 12_000 })
    if ((await bubble.innerText()).includes('おかえり')) throw new Error('時間がたっても「おかえり！」が消えない')
    // 自動更新で取り直しても、もう一度は出ない
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
    await p.waitForTimeout(1_000)
    if ((await bubble.innerText()).includes('おかえり')) throw new Error('取り直したら「おかえり！」がもう一度出た')
    await c.close()
  })

  await step('端末の「動きを減らす」では、スライムが床の真ん中あたりで止まり、設定を変えるとすぐ合わせる（#215・#293）', async () => {
    const c = await newContext()
    await c.addInitScript(() => localStorage.setItem('pomo-slime:onboarded', '1'))
    const p = await c.newPage()
    p.on('pageerror', e => pageErrors.push(`動きを減らす（#293）: ${e.message}`))
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await p.goto(`${base}/`, { waitUntil: 'networkidle' })
    await p.getByRole('button', { name: /はじめる/ }).first().waitFor({ timeout: 10_000 })
    const where = () => p.locator('.slime-bubble:not(.guest-bubble)').first().evaluate(el => {
      const s = el.parentElement.style
      return `${s.left} ${s.top}`
    })
    const first = await where()
    if (first !== '45% 79%') throw new Error(`床の真ん中あたりにいない: ${first}`)
    await p.waitForTimeout(1_500)
    if (await where() !== first) throw new Error(`動きを減らす設定なのに歩いている: ${first} → ${await where()}`)
    // 開いたまま設定を切ると歩きだし、また入れると真ん中にもどって止まる
    await p.emulateMedia({ reducedMotion: 'no-preference' })
    await p.waitForFunction(f => {
      const s = document.querySelector('.slime-bubble:not(.guest-bubble)')?.parentElement?.style
      return s && `${s.left} ${s.top}` !== f
    }, first, { timeout: 10_000 }).catch(() => { throw new Error('設定を切っても歩きださない') })
    await p.emulateMedia({ reducedMotion: 'reduce' })
    await p.waitForFunction(() => {
      const s = document.querySelector('.slime-bubble:not(.guest-bubble)')?.parentElement?.style
      return s && `${s.left} ${s.top}` === '45% 79%'
    }, null, { timeout: 5_000 }).catch(async () => { throw new Error(`設定を入れなおしても真ん中にもどらない: ${await where()}`) })
    await c.close()
  })

  await step('画面のエラーが出ていない', async () => {
    if (pageErrors.length) throw new Error(pageErrors.join('\n'))
  })

  await step('CSP 違反が1件も出ていない（#273）', async () => {
    if (cspViolations.length) throw new Error(`CSP 違反 ${cspViolations.length}件:\n${[...new Set(cspViolations)].join('\n')}`)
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
