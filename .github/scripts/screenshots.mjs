// デモモードのビルドを開いて、主要画面のスクリーンショットを撮る。
// 使い方: node screenshots.mjs <URL> <保存先フォルダ>
// 撮った画面の一覧を JSON で標準出力に出す（PRコメント作成で使う）。
// README の絵だけを撮るとき（#268）: node screenshots.mjs --readme <URL> <保存先フォルダ>
//   下の README_SHOTS の画面を、スマホの幅で <名前>.png として書き出す（ふつうは scripts/readme-images.sh から呼ぶ）
import { chromium } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'

const args = process.argv.slice(2)
const readme = args[0] === '--readme'
const [base, outDir] = readme ? args.slice(1) : args
fs.mkdirSync(outDir, { recursive: true })

// README（docs/images/）に載せる絵。ファイル名 → 撮る画面（下の SCREENS の id）。
// 画面を変えたら scripts/readme-images.sh で撮り直す
const README_SHOTS = {
  'home':          'home-first',
  'focus':         'running',
  'book':          'book',
  'log':           'log',
  'onboarding':    'onboarding',
  'login':         'login',
  'form-muscle':   'form-muscle',
  'form-gorigori': 'form-gorigori',
  'form-king':     'form-king',
  'guest':         'guest',
  'break':         'break-pet',
}
const readmeName = Object.fromEntries(Object.entries(README_SHOTS).map(([name, id]) => [id, name]))

// 画面ごとの開き方。tab はヘッダーのタブボタンの文字の一部。
const SCREENS = [
  { id: 'login',    label: 'ログイン',     query: '?demo=logged-out' },
  // 描画で失敗したとき（#150）。画面全体が消えずに知らせが出る
  { id: 'crash',    label: '表示に失敗したとき', query: '?crash=1' },
  { id: 'onboarding', label: '初めての案内', fresh: true },
  // 使い方は4枚（#259）: 世話を選んで集中 → 姿が育つ → ずかん・おきゃくさん → 弱るけどすぐ戻る
  { id: 'onboarding-2', label: '初めての案内（2枚目・姿が育つ）', fresh: true, click: ['つぎへ'] },
  { id: 'onboarding-3', label: '初めての案内（3枚目・ずかん）', fresh: true, click: ['つぎへ', 'つぎへ'] },
  { id: 'onboarding-4', label: '初めての案内（4枚目・弱るけどすぐ戻る）', fresh: true, click: ['つぎへ', 'つぎへ', 'つぎへ'] },
  { id: 'home',     label: 'ホーム',       tab: 'ホーム', fullPage: true },
  // 開いた直後の1画面。「はじめる」が画面の外なら下に帯が出る（#133）
  { id: 'home-first', label: 'ホーム（開いた直後の1画面）', tab: 'ホーム' },
  // 端末の「動きを減らす」設定（#215）: スライムは歩きまわらず、床の真ん中あたりで止まっている
  { id: 'home-reduced-motion', label: 'ホーム（動きを減らす設定）', tab: 'ホーム', reducedMotion: true },
  { id: 'log',      label: 'きろく',       tab: 'きろく' },
  // 記録が1000回より多いとき（#253）: 全期間の回数はサーバーで数えた合計。グラフと履歴は新しい分だけと一言そえる
  { id: 'log-all',  label: 'きろく（全期間・記録が1000回より多いとき）', query: '?older=1200', tab: 'きろく', click: '全期間', fullPage: true },
  { id: 'settings', label: 'せってい',     tab: 'せってい', fullPage: true },
  // 通知が出せない端末（Android の Chrome など、#316）: 「許可する」は出さず、音で知らせると書く
  { id: 'settings-no-notify', label: 'せってい（通知が出せない端末）', tab: 'せってい', noNotify: true },
  // ひとこと送る（#154）: 送ったあと・管理者に出る「とどいた声」
  { id: 'feedback-sent',  label: 'ひとこと送る（送ったあと）', tab: 'せってい', fill: [['.fb-text', 'ずかんの絵がかわいい！']], click: '送る' },
  { id: 'feedback-admin', label: 'とどいた声（管理者だけ）', query: '?admin=1', tab: 'せってい', fullPage: true },
  { id: 'outfit',   label: '着せ替え（からだの色）', tab: 'ホーム', click: 'きせかえ' },
  { id: 'outfit-star', label: '着せ替え（頭の星とほっぺの色）', query: '?count=45', tab: 'ホーム', click: ['きせかえ', 'ほし・ほっぺ'] },
  { id: 'outfit-hat',  label: '着せ替え（あたま）',     query: '?count=60', tab: 'ホーム', click: ['きせかえ', 'あたま'] },
  { id: 'look-mix',    label: '組み合わせ: 青いからだ・赤い星とほっぺ・おうかん', query: '?look=2-6-5', tab: 'ホーム' },
  { id: 'look-face',   label: '組み合わせ: みどりのからだ・ラベンダーの星とほっぺ（帽子なし）', query: '?look=1-4-0', tab: 'ホーム' },
  { id: 'theme-pick', label: '部屋のテーマを選ぶ', tab: 'ホーム', click: 'へや' },
  // 世話を選ぶ・休憩中の触れ合い
  { id: 'care-play',  label: '世話: あそぶを選んだところ', tab: 'ホーム', clickSelector: '[role=radio]:has-text("あそぶ")', fullPage: true },
  { id: 'welcome-back', label: '3日ぶりに開いたとき（おかえり）', query: '?away=3&form=hungry', tab: 'ホーム' },
  { id: 'break-pet',  label: '休憩中（なでられる）',       query: '?pet=1', tab: 'ホーム', click: 'なでる' },
  { id: 'try-fab',   label: 'ためし用ページ（/try）のボタン',  query: '?try=1', tab: 'ホーム' },
  // ほかの端末（スマホなど）で集中中に、こちらで「はじめる」を押したときの確かめる窓（#242）
  { id: 'start-elsewhere', label: 'ほかの端末で集中中に「はじめる」を押した', query: '?other=10', tab: 'ホーム', clickSelector: '.timer-card .timer-main' },
  { id: 'try-panel', label: 'ためすパネル', query: '?try=1', tab: 'ホーム', clickSelector: '.try-fab' },
  { id: 'try-next-day', label: 'ためすパネルで1日すすめた（おなかが減る）', query: '?try=1', tab: 'ホーム', clickSelector: '.try-fab', click: '+1日' },
  { id: 'break-talk', label: '休憩中に話しかけた（はらぺこ）', query: '?pet=1&form=hungry', tab: 'ホーム', click: '話しかける' },
  { id: 'break-talk-muscle', label: '休憩中に話しかけた（ムキムキ）', query: '?pet=1&form=muscle', tab: 'ホーム', click: '話しかける' },
  // スライムの姿（#87）と、ずかん
  { id: 'form-melted', label: '様子: とけちゃった', query: '?form=melted', tab: 'ホーム' },
  { id: 'form-hungry', label: '様子: はらぺこ',     query: '?form=hungry', tab: 'ホーム' },
  { id: 'form-sulky',  label: '様子: しょんぼり',   query: '?form=sulky', tab: 'ホーム' },
  // 次に起きること（#137）: 部屋のおなか・ごきげんの下に1行
  { id: 'growth-next',    label: '次に起きること（トレーニングを選んだとき）', tab: 'ホーム', clickSelector: '[role=radio]:has-text("トレーニング")' },
  { id: 'growth-decline', label: '次に起きること（明日もどりそうなとき）', query: '?decline=1', tab: 'ホーム' },
  // 育ちの姿（#139・#140）: 直近7日間の世話で決まる
  { id: 'form-nonbiri',  label: '育ち: のんびり',     query: '?form=nonbiri', tab: 'ホーム' },
  { id: 'form-muscle',   label: '育ち: ムキムキ',     query: '?form=muscle', tab: 'ホーム' },
  { id: 'form-chubby',   label: '育ち: ぽっちゃり',   query: '?form=chubby&outfit=5', tab: 'ホーム' },
  { id: 'form-bouncy',   label: '育ち: ぴょんぴょん', query: '?form=bouncy', tab: 'ホーム' },
  { id: 'form-round',    label: '育ち: まんまる',     query: '?form=round', tab: 'ホーム' },
  { id: 'form-gorigori', label: '育ち: ゴリゴリ',     query: '?form=gorigori&outfit=7', tab: 'ホーム' },
  { id: 'form-dossiri',  label: '育ち: どっしり',     query: '?form=dossiri', tab: 'ホーム' },
  { id: 'form-kirakira', label: '育ち: きらきら',     query: '?form=kirakira&outfit=8', tab: 'ホーム' },
  { id: 'form-king',     label: '育ち: まんまるキング', query: '?form=king&outfit=5', tab: 'ホーム' },
  { id: 'book',        label: 'スライムずかん（全部見た）', query: '?seen=all', tab: 'ホーム', click: 'ずかん' },
  // 同じブラウザで先に ?seen=all を撮るので、この端末の記録を消してから撮る（アカウントの記録だけが出る、#118）
  // キーボードで使うとき（#230）: 窓の中で Tab を押すと「とじる」に枠が出て、後ろの画面には進まない
  { id: 'book-keyboard', label: 'スライムずかん（キーボードで Tab を押したとき）', tab: 'ホーム', click: 'ずかん', keys: ['Tab'] },
  { id: 'book-first',  label: 'スライムずかん（この端末では初めて）', tab: 'ホーム', click: 'ずかん', clearSeen: true },
  // 名前の変更（キーボードでも開けるボタン）。入力欄は16px（iPhoneで拡大されない）
  { id: 'name-edit',   label: '名前を変える', tab: 'ホーム', clickSelector: '.name-btn' },
  // おきゃくさん（#136）: 今日3回集中した日だけ部屋に来る。触るとひとこと。会ったものはずかんに残る
  { id: 'guest',       label: 'おきゃくさん（今日75分集中した日）', query: '?today=3', tab: 'ホーム' },
  { id: 'guest-talk',  label: 'おきゃくさんに触ったとき', query: '?today=3', tab: 'ホーム', clickSelector: '[data-testid=guest]' },
  { id: 'guest-hint',  label: 'おきゃくさんまであと25分', query: '?today=2', tab: 'ホーム' },
  { id: 'book-guest',  label: 'ずかん: おきゃくさん', query: '?today=3', tab: 'ホーム', click: 'ずかん', scrollTo: '[data-testid=book-guest] >> nth=5' },
  // 帽子のある着せ替え（頭にのる位置を確かめる）
  { id: 'hat-crown',  label: '着せ替え: おうじさま',   query: '?outfit=5', tab: 'ホーム' },
  { id: 'hat-santa',  label: '着せ替え: サンタ',       query: '?outfit=6', tab: 'ホーム' },
  { id: 'hat-helmet', label: '着せ替え: うちゅうじん', query: '?outfit=7', tab: 'ホーム' },
  { id: 'hat-ribbon',  label: '着せ替え: リボン',   query: '?outfit=8', tab: 'ホーム' },
  { id: 'hat-leaf',    label: '着せ替え: ふたば',   query: '?outfit=9', tab: 'ホーム' },
  { id: 'hat-catears', label: '着せ替え: ねこみみ', query: '?outfit=10', tab: 'ホーム' },
  // 動き（#97）: スライムの絵を連続で撮って GIF にする（帽子が頭と一緒に上下するか）。PCだけ
  { id: 'motion-crown',  label: '動き: おうじさま（ジャンプ）',   query: '?outfit=5', tab: 'ホーム', click: 'きせかえ', motion: '.wd-slime' },
  { id: 'motion-santa',  label: '動き: サンタ（ジャンプ）',       query: '?outfit=6', tab: 'ホーム', click: 'きせかえ', motion: '.wd-slime' },
  { id: 'motion-helmet', label: '動き: うちゅうじん（ジャンプ）', query: '?outfit=7', tab: 'ホーム', click: 'きせかえ', motion: '.wd-slime' },
  // 集中した回数で部屋が育つ（1回目・20回・60回）
  { id: 'room-1',   label: '部屋: 1回集中',  query: '?count=1',  tab: 'ホーム' },
  { id: 'room-20',  label: '部屋: 20回集中', query: '?count=20', tab: 'ホーム' },
  { id: 'room-60',  label: '部屋: 60回集中', query: '?count=60', tab: 'ホーム' },
  // 部屋のテーマ（暖かい部屋は「ホーム」で撮れている）
  { id: 'theme-forest', label: 'テーマ: 夜の森',   query: '?theme=forest&count=12',  tab: 'ホーム' },
  { id: 'theme-ocean',  label: 'テーマ: 海辺',     query: '?theme=ocean&count=30',   tab: 'ホーム' },
  { id: 'theme-sakura', label: 'テーマ: 桜の部屋', query: '?theme=sakura&count=60',  tab: 'ホーム' },
  { id: 'theme-night',  label: 'テーマ: 宇宙',     query: '?theme=night&count=100',  tab: 'ホーム' },
  // 開いたときの読み込みが失敗したとき（#213）。1回目が落ちて送り直している間と、送り直し（2・5・10・15秒）が全部だめだったとき
  { id: 'load-slow',   label: '開いたときの読み込みを送り直している間', query: '?fail=slime', wait: 3_000 },
  { id: 'load-failed', label: '開いたときに読み込めなかったとき（もう一度）', query: '?fail=slime', wait: 36_000 },
  // タイマーを動かすと localStorage に残ってタブがロックされるので、必ず最後に撮る
  { id: 'running',  label: '集中中',       tab: 'ホーム', click: 'はじめる' },
  // 集中の開始を送り直しても記録できなかったとき（#205）。送り直し（2秒・5秒・10秒）を待ってから撮る。
  // 前の「集中中」のタイマーが残らないよう、タイマーを消してから開く
  { id: 'start-failed', label: '集中の開始を記録できなかったとき', query: '?fail=start', tab: 'ホーム', clearTimer: true, click: 'はじめる', wait: 19_000 },
]
const VIEWPORTS = [
  { id: 'desktop', width: 1280, height: 800 },
  { id: 'mobile',  width: 390,  height: 844 },
].filter(vp => !readme || vp.id === 'mobile')

// 動きの撮影: 絵（と帽子）のまわりを30回続けて撮り、コマごとの PNG を <id>/ に置く（id は motion- で始める）。
// GIF にまとめるのは pr-screenshots.yml の次の手順（motion_gif.py）。
// 画面側が今のコマ番号を data-frame に出していればコマ順に並べ、同じコマは1枚にする（#97）。
// 出していない（GIF のままの）版は撮った順に並べ、続けて同じ絵になった分だけ省く
async function shootMotion(page, s, vp) {
  const el = page.locator(s.motion).first()
  const box = await el.boundingBox()
  if (!box) throw new Error('動きを撮る場所が見つからない')
  // 帽子は絵の枠より上にはみ出すので、上を広めに撮る
  const clip = { x: Math.max(0, box.x - 16), y: Math.max(0, box.y - 48), width: box.width + 32, height: box.height + 64 }
  const dir = path.join(outDir, s.id)
  fs.mkdirSync(dir, { recursive: true })
  const counter = el.locator('[data-frame]').first()
  const numbered = (await counter.count()) > 0
  const frameNow = () => counter.getAttribute('data-frame').then(Number)
  const taken = []
  for (let i = 0; i < (numbered ? 60 : 30); i++) {
    const before = numbered ? await frameNow() : null
    const buf = await page.screenshot({ clip })
    // 撮っている間にコマが進んだら、どのコマか分からないので使わない
    if (numbered && (await frameNow()) !== before) continue
    taken.push({ frame: before, buf })
    await page.waitForTimeout(20)
  }
  let frames
  if (numbered) {
    const byFrame = new Map()
    for (const t of taken) if (!byFrame.has(t.frame)) byFrame.set(t.frame, t.buf)
    frames = [...byFrame.keys()].sort((a, b) => a - b).map(k => byFrame.get(k))
  } else {
    frames = taken.map(t => t.buf).filter((b, i, a) => i === 0 || !b.equals(a[i - 1]))
  }
  frames.forEach((b, i) => fs.writeFileSync(path.join(dir, `${String(i).padStart(2, '0')}.png`), b))
  shots.push({ id: s.id, label: s.label, viewport: vp.id, file: `${s.id}.gif`, width: 240 })
}

const browser = await chromium.launch()
const shots = []
for (const vp of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: 1, locale: 'ja-JP', timezoneId: 'Asia/Tokyo' })
  // 初めての案内（#69）は、案内そのものを撮る画面（fresh）以外では出さない
  await ctx.addInitScript(() => {
    if (!sessionStorage.getItem('shot-fresh')) localStorage.setItem('pomo-slime:onboarded', '1')
    // 通知が出せない端末の画面（noNotify）で覚えた印を、次の画面に持ちこさない（#316）
    localStorage.removeItem('pomo-slime:notification-unusable')
  })
  for (const s of SCREENS) {
    if (s.motion && vp.id !== 'desktop') continue
    // README の絵だけ撮るときは、それ以外の画面をとばす（撮る順番は SCREENS のまま。集中中は最後）
    if (readme && !readmeName[s.id]) continue
    const page = await ctx.newPage()
    if (s.clearSeen) {
      await page.addInitScript(() => localStorage.removeItem('pomo-slime:seen-forms'))
    }
    if (s.clearTimer) {
      await page.addInitScript(() => localStorage.removeItem('pomo-slime:timer'))
    }
    if (s.noNotify) {
      // Android の Chrome のように、許可は聞けるのに new Notification が例外になるブラウザにする（#316）
      await page.addInitScript(() => {
        window.Notification = class {
          static permission = 'default'
          static requestPermission = async () => 'default'
          constructor() { throw new TypeError("Failed to construct 'Notification': Illegal constructor.") }
        }
      })
    }
    if (s.fresh) {
      await page.addInitScript(() => {
        sessionStorage.setItem('shot-fresh', '1')
        localStorage.removeItem('pomo-slime:onboarded')
      })
    }
    const file = readme ? `${readmeName[s.id]}.png` : `${s.id}-${vp.id}.png`
    try {
      if (s.reducedMotion) await page.emulateMedia({ reducedMotion: 'reduce' })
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
      // fill は [セレクタ, 入れる文字] の配列（入力欄に書いてから押す画面のため）
      for (const [selector, value] of s.fill ?? []) {
        await page.locator(selector).first().fill(value)
      }
      // click は1つのボタン名か、順に押すボタン名の配列
      for (const name of [s.click ?? []].flat()) {
        // タブ（role="tab"）のボタンも押せるようにする（きせかえの「ほし」「あたま」など）
        await page.getByRole('button', { name }).or(page.getByRole('tab', { name, exact: true })).first().click()
        await page.waitForTimeout(600)
      }
      // keys は、押したあとにキーボードで押すキー（フォーカスの枠を見るときなど、#230）
      for (const key of s.keys ?? []) {
        await page.keyboard.press(key)
        await page.waitForTimeout(200)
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
      // scrollTo は、中でスクロールする一覧（ずかんなど）の下の方を撮るときに、その要素まで動かす
      if (s.scrollTo) {
        await page.locator(s.scrollTo).first().scrollIntoViewIfNeeded()
        await page.waitForTimeout(300)
      }
      // wait は、押したあとしばらくして出るもの（送り直しのあとのお知らせなど）を待つ時間
      if (s.wait) await page.waitForTimeout(s.wait)
      await page.waitForTimeout(300)
      if (s.motion) {
        await shootMotion(page, s, vp)
        await page.close()
        continue
      }
      await page.screenshot({ path: path.join(outDir, file), fullPage: !!s.fullPage })
      shots.push({ id: s.id, label: s.label, viewport: vp.id, file })
    } catch (e) {
      console.error(`撮影失敗: ${s.id} (${vp.id}): ${e.message}`)
    }
    if (s.clearSeen) {
      // 後の画面で「ずかんにのった」のお知らせが割り込まないよう、全部見た状態に戻す
      await page.evaluate(() => localStorage.setItem('pomo-slime:seen-forms',
        JSON.stringify(['normal', 'happy', 'hungry', 'melted', 'chubby', 'fit', 'sulky']))).catch(() => {})
    }
    await page.close()
  }
  await ctx.close()
}
await browser.close()
console.log(JSON.stringify(shots))
// README の絵が1枚でも撮れなかったら失敗にする（古い絵が残ったまま気づかないのを防ぐ）
if (readme) {
  const missing = Object.keys(README_SHOTS).filter(name => !shots.some(t => t.file === `${name}.png`))
  if (missing.length) {
    console.error(`README の絵を撮れなかった: ${missing.join(', ')}`)
    process.exit(1)
  }
}
