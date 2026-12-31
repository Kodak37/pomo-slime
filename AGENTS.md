# AGENTS.md — このリポジトリで AI エージェントが作業するときの決まり

Claude Code・Codex など、どのエージェントでも読む前提で書いています。アプリの中身（機能・構成・API）は [`CLAUDE.md`](CLAUDE.md)、方針と優先順位は [`docs/VISION.md`](docs/VISION.md)。
ここに書くのは「どう進めるか」と「同じ失敗をくり返さないための確認」です。Kodak（持ち主）に言われたこと・失敗から学んだことは、ここに足していきます。

## 進め方（HOTL）

- 持ち主の Kodak は、エージェントに任せて見守る進め方（Human on the loop）を試している。**直す・作るかどうかを Kodak に聞かない。** 決めて進め、何をしたかをあとで見られるようにする
  - 例外として先に聞くのは2つだけ: お金がかかること（有料のサービス・プラン）と、本番のデータを消す・壊すこと
- 1つの Issue に1つの PR。Issue には「なぜ」、PR には Before / After と「なぜ」を書く
- 全体の進み具合は Issue #12 に1か所でまとめる。Kodak に聞きたいことも #12 の「Kodakに聞きたいこと」に並べ、答えは待たずに進める
- Kodak の声（使ってみての感想・バグ）は Issue にしてから直す
- 文言は日本語。アプリの中の言葉は、子どもでも読めるやさしい言い方にする

## マージと本番に出す流れ

1. `dev` から `fix/…`・`feat/…`・`docs/…` のブランチを切り、`dev` へ PR
2. CI（lint・テスト・型チェック・ビルド・バックエンド）が通り、スクショ（下の確認）を見てから squash マージ
3. `dev` → `main` のリリース PR を作り、CI が通ったら merge コミットでマージ（`main` へのマージで Render が自動で本番に出す）
4. Actions の Deploy が成功したかを見る。本番が壊れたら、すぐに revert してから原因を調べる
5. Issue を閉じ、#12 に1行足す
6. 使い終わった作業ブランチは残さない。マージで GitHub が自動で消す設定にする（#243）。マージしない確かめ用ブランチは作業の終わりに消し、消せないときは #12 に名前を書く。`main`・`dev`・`pr-screenshots` は消さない

## マージ前の確認（スクショ）

PR ごとに `.github/workflows/pr-screenshots.yml` が全画面を before / after で撮る（しくみは [`docs/pr-screenshots.md`](docs/pr-screenshots.md)）。マージする前に、変えた画面の after を実際に開いて見る。

- **画面を変えたら README の絵も撮り直す。** `bash scripts/readme-images.sh`（`docs/images/` に同じ名前で書き出す。撮る画面は `.github/scripts/screenshots.mjs` の `README_SHOTS`）。手元にブラウザを入れられないときは、PR に `readme-images` ラベルを付けると Actions が撮ってそのブランチにコミットする（#268）
  - 失敗例（#268）: 12/26 に撮った絵のまま、画面の変更が11回入り、README の絵が本番と違っていた
- **止まった画面だけで終わらせない。** 押したあと・反応している間・休憩中など、動いている瞬間の見た目も撮る（`click`・`clickSelector`・`motion` を使う）
  - 失敗例（#182）: 話しかけた反応の3.5秒だけ、育った姿が元のスライムの絵に戻っていた。スクショが止まった画面だけだったので見落とし、本番に出してから Kodak に見つけてもらった
- **姿・帽子・状態の組み合わせで見る。** 見た目を変えたときは、育ちの姿（ムキムキなど）・様子の姿（はらぺこなど）・帽子ありで、それぞれ1枚は確認する（`?form=`・`?outfit=`・`?look=`）
- 文字があふれていないか、ふきだしや帽子が絵に隠れていないかを、スマホの幅で見る

## ひと通りの流れの自動テスト

CI の `e2e` は、本物のブラウザでデモを開き、ためすパネルの時計を60倍にして「集中を始める → 25分たつ → 休憩で話しかける → 休憩が終わる」を通したあと、同じページのまま「きせかえで色を変える → へや → ずかん → きろく → せってい → ホーム」を開いて閉じる（`.github/scripts/e2e.mjs`、#206）。
時間がたってから起きること・押したあとの見た目を変えたときは、ここに確かめる手順を足す。
- 同じ e2e の中で、主な9画面（ログイン・使い方・ホーム・集中中・休憩中・ずかん・きせかえとへや・きろく・せってい）のアクセシビリティを axe-core で調べ、重さが serious・critical のものが1件でもあれば落とす（`.github/scripts/a11y.mjs`、#283）。区切り（`landmark-one-main`・`region`・`landmark-unique`）は moderate でも落とす（#287）。画面の中身は `<main>` の中に置き、上の帯は `<header>`、タブなどの並びは `<nav aria-label="…">` にする。`nav` が2つ以上あるときは `aria-label` で別の名前を付ける。文字の色は `index.css` の役割の色を使い、地とのコントラスト 4.5 以上を保つ。名前（`aria-label`）は役割のある要素に付け、見えている文字を頭に入れる。新しい画面を足したら `SCREENS` にも足す。外す規則は `DISABLED` に理由を書く
- ブラウザの時計は、いつ動かしても同じ「水曜日の12時（日本時間）」から始める（`START`、#270）。新しいブラウザ（context）を開くときは `newContext()` を使い、実際の時刻に左右されないようにする
  - 失敗例（#270）: 夜23時35分すぎに CI が動くと、60倍で25分すすめる間にアプリの中で日付が変わり、「今日の完了回数」が1回にもどって落ちていた

## 手で触って確かめる（ためし用ページ）

`https://pomo-slime.onrender.com/try/`（手元では `npm run build:try` → `npx vite preview --outDir dist-try --base /try/`）。
データはブラウザの中だけで、本番には触れない。左下の「ためす」から、時間の早送り・姿やおなかの切り替え・休憩の触れ合いなどがすぐできる。
タイマーや日をまたぐ動きは、スクショよりここで実際に動かして確かめる。
- 検索には出さない（#359）。`--mode try`・`--mode demo` のビルドだけ `vite.config.ts` が `<meta name="robots" content="noindex">` を足し、サーバーも `/try/` の返事に `X-Robots-Tag: noindex` を付ける（`backend/static.go`）。`canonical`・`og:url` は本物（`/`）を指したまま。本物のページには noindex を付けない（CI の frontend と Deploy check が見る）
- `frontend/public/robots.txt` で `/try/` を止めない。止めると noindex が読まれず、中身のないリンクだけが検索に出ることがある

## 手元でのテスト

```bash
# フロント
cd frontend && npm ci && npm run lint && npm test && npm run build
# バックエンド（DB を使うテストは TEST_DATABASE_URL があるときだけ動く）
cd backend && go vet ./... && go run honnef.co/go/tools/cmd/staticcheck@v0.8.2 ./... && gofmt -l . && go test ./...
# 依存ライブラリの穴（脆弱性）チェック（CI の audit と同じ、#216）
cd frontend && npm audit --omit=dev --audit-level=high
cd frontend && npm audit --audit-level=critical   # 開発用（vite・vitest など）も含む。critical で落ちる（#286）
cd backend && go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./...
```

- 本番用は high、開発用も含めると critical で CI が落ちる。開発用の穴は手元の `npm run dev` やテストのサーバーがねらわれる種類なので、本番に入らないからと放っておかない（#286）
- vitest 5 からは node の型が自動で入らない。テストで `node:fs` などを使うときは、ファイルの頭に `/// <reference types="node" />` を書く（#286）

## フロントの依存の版（#290）

- 道具は小さくこまめに上げる。古い版にとどまるほど、穴が見つかったときに一度に大きく上げることになり、壊れたときに原因が分かりにくい（#286 では vitest を 3 → 5 に、メジャーを2つ飛ばした）
- `package.json` の下限（`^8.4.6` の `8.4.6`）は、lock に入っている版にそろえる。下限が古いままだと、穴のある古い版でも「合っている」ことになる
- `@types/node` のメジャーは、実際に動かす Node（`Dockerfile` と CI の `node-version`、いまは 24）に合わせる。型だけ上げると、Node 24 に無い API を使っても型チェックを通ってしまう。上げるときは Node そのものと同じ PR で上げる（Go の版をそろえた #224 と同じ考え方）。`ncu -u` でまちがえて上げないよう、`frontend/.ncurc.json` の `reject` で外している
- TypeScript は 7（`tsc` を Go で作り直した版、#292）。7 には 6 までの JavaScript の API（`import ts from 'typescript'` で使う `ts.createProgram` など）が無い。いま `typescript` に頼っているのは `tsc -b` だけ。`typescript` を読み込んで動く道具（typescript-eslint など）を足すときは、7 で動くかを先に確かめる
- 7 の `tsc` は OS ごとのバイナリ（`@typescript/typescript-linux-x64` など）で配られる。linux のものは静的リンクなので、本番の Docker（`node:24-alpine`、musl）でもそのまま動く。lock から OS ごとの項目を消さない

## lint の指摘（#293）

- `npm run lint`（oxlint）の指摘は0件に保つ。warning は CI を落とさないが、出たままにすると本当に見るべき新しい指摘がうもれる
- React の規則（`react/purity`・`react/immutability`・`react/set-state-in-effect` など）は、規則ごと `.oxlintrc.json` で切らない。まず直す（描くたびに変わる値は `useState` の初期化で1度だけ作る、effect から呼ぶ最新の関数は `useEffectEvent`、届いた・変わったときに決まる値はその知らせの中で setState する、ほかの値から決まるものは描くときに計算する）
- 直せないもの（サーバーから読むなど、外の仕組みに合わせる effect で、いまの書き方が正しいもの）だけ、その行に `// oxlint-disable-next-line 規則 -- 理由` を書いて外す

## Go の版

- `backend/go.mod` の `go`・`Dockerfile` の `golang:…-alpine`・CI（backend と audit。どちらも go.mod を読む）は同じ版にする。上げるときは go.mod と Dockerfile を同じ PR で変える
  - 失敗例（#224）: 本番の Docker が `golang:alpine`（最新）で、CI は go.mod の古い版だったので、CI で通ったのと違う Go で本番が作られていた
- 本番の実行用の土台（`Dockerfile` の Stage 3 の `alpine:3.xx`）も版を決めておく。`latest` にしない。上げるときは Dockerfile のその行を直す。サーバーは root ではなく `app` ユーザーで動くので、`/app` の下にファイルを書く作りにしない（#280）

## バックエンドの書き方

- API の返事は `handler.WriteJSON` で書く（`Content-Type: application/json` が付き、書けなかったときはログに残る）。`json.NewEncoder(w).Encode` を直接使わない（#248）
- DB から一覧を読んだら、`rows.Next()` のあとに `rows.Err()` を確かめる（#248）
- DB への同時接続は10本まで（`backend/db/db.go` の定数、#310）。トランザクション（`tx`）の中では `tx.` だけを使い、`db.DB.` を呼ばない。呼ぶと1つのリクエストが接続を2本使い、アクセスが重なったときに上限で詰まって止まる
- DB を使う `model` の関数は最初の引数に `ctx context.Context` を受け取り、`QueryContext`・`QueryRowContext`・`ExecContext`・`BeginTx(ctx, nil)` で呼ぶ。ハンドラーは `r.Context()` を渡し、エラーは `writeError(w, r, err)` で返す（#313）。`context` を受け取らない呼び出しがあると CI の backend が落とす
  - `/api/` のリクエストには10秒の上限がつく（`middleware.go` の `apiDeadline`）。読むだけ（GET）は画面を閉じたら止まり、書く（POST・PUT）は画面を閉じても上限まで続ける。電波が切れても世話やごほうびが消えないようにするため
  - 起動時のテーブル作り・移行は60秒まで（`db.setupTimeout`）
- 起動時の移行（`backend/db/db.go` の `migrate`）は、足りない列・索引・制約だけを流す（#329）。新しい列は `migrateColumns`、索引は `migrateIndexes`、制約は `migrateConstraints` に1行足す。`ALTER TABLE` や `CREATE INDEX` を、`IF NOT EXISTS` だからと毎回流す形に戻さない。1文ごとにロックの待ちは3秒まで（`ddlLockTimeout`）、取れなければ間をおいて5回まで流し直し、だめなら起動しない（Render は前の版を動かしたまま）
  - 失敗例（#329）: 列がそろっていても毎回 `ALTER TABLE slimes` を流していたので、`slimes` の行を持ったまま開いたトランザクションがあると、デプロイのたびに表全体のロック待ちに入り、その後ろでほかの人の `GET /api/slime` まで止まっていた
- サーバーの起動と止め方は `backend/server.go` の `runServer`。SIGTERM（Render の再デプロイ）を受けたら新しい接続を止め、処理中のリクエストの返事が返るまで最大20秒（`shutdownGrace`）待ってから main を終える（#323）。待ちは `/api/` の上限（10秒）より長く、Render が SIGTERM のあと待ってくれる30秒より短くする（#324、`TestShutdownGraceFitsRender`）。`ListenAndServe` を直接呼んで、`Shutdown` を別の goroutine に任せる形に戻さない
  - 失敗例（#323）: `Shutdown` を呼ぶと `ListenAndServe` がすぐ戻るので、`Shutdown` が待っている途中で main が終わり、デプロイの瞬間の完了の送信が約1msで切れていた
- ログインの鍵（Supabase の JWKS）は起動のとき `handler.InitAuth` が取る（#324）。`SUPABASE_URL` が空・形がおかしいときは起動しない。形は正しいのに取れないときは起動はして、裏で15秒ごとに取り直す。そのあいだ `/api/health` は 503 `auth_keys_missing`、ログインの要る API は 503 `auth_unavailable`（401 にすると画面が「ログインし直して」と出す）。`keyfunc.NewDefault` に戻さない（最初の取得の失敗を黙って見のがし、鍵0個のまま動く）
  - 失敗例（#324）: 未ログインの 401 は鍵がなくても返るので、本番確認の「/api/slime が 401」では鍵がないことに気づけなかった。ログインが動くかは health で見る
- 集中の開始・「今日」の分は DB の時計（`NOW()`）で記録している。それと比べる「今」も、同じ SQL で `NOW()` を一緒に読んで使い、`time.Now()`（サーバーの時計）を混ぜない（#343）。`model/slime.go`・`model/guest.go` で `time.Now` を呼ぶと `TestModelUsesDBClock` が落とす
  - 失敗例（#343）: 開始は DB の時計、終える判定はサーバーの時計だったので、2つがずれると最後まで集中しても数えられない・早く終えられることがあった
- 日の区切り（「今日」・連続・週・月）は、サーバーもきろくの画面も日本時間にそろえる（#344）。フロントで日を区切るときは `frontend/src/lib/logStats.ts` の `dayKey`・`jstStartOfDay`・`periodStart` を使い、`getDate()`・`setHours(0, 0, 0, 0)` で端末の日付を使わない。時間帯・曜日のグラフと時刻の表示だけは本人の生活の時刻なので端末の時刻のまま
  - 失敗例（#344）: きろくだけ端末の日付で区切っていたので、日本の外ではタイマーの「今日1回」ときろくの今日のマス「3回」が食いちがっていた
- 人が送る文字列・数は、DB に入れる前に「DB に入る形か」を確かめて 400 `invalid_input` で断る（#326）。PostgreSQL の文字列には NUL（`\u0000`）が入らない。`id` の列は INTEGER（32ビット）なので、それより大きい数も断る（URL の `{id}` は `pathID` が見る）。本人が打たないもの（User-Agent など）は断らず、`strings.ToValidUTF8` などで直して保存する
  - 失敗例（#326）: ひとことの本文に NUL、見た目の id に 3000000000 を送ると、DB に断られて 500 internal になり、ログに「内部エラー」と残っていた
- 同じ人の同時のリクエストを順番にするロックは、行がまだない人にも効くものにする（#333）。`SELECT ... FOR UPDATE` は返った行しかロックしないので、行がない人には何も効かない。そういうときはユーザーごとの advisory lock（`pg_advisory_xact_lock(種類の番号, hashtext(user_id))`、トランザクションの終わりで外れる）を使う。同時のテストは `concurrently`（`model/concurrency_test.go`）で、行がある人とない人の両方を確かめる
  - 失敗例（#333）: ひとことの連投の上限（1時間に5件）を slimes の行のロックで守っていたので、まだスライムを開いていない人が12件同時に送ると6〜8件保存されていた
- スライムの行は最初の `GET /api/slime` で作られる。まだ行がない人には、読む道（`GET /api/look`・`GET /api/room` など）は初めの値を返し、書きこむ道は `sql.ErrNoRows`（404 `not_found`）で断って何も保存しない（#342、`model/no_slime_test.go`）。新しい道を足したら、このテストにも足す
- サーバーと画面の両方に同じ値を書く決まり（解放の表・育ちの境目・触れ合える時間・おなかとごきげんの減る速さ・おきゃくさん・部屋のテーマ・名前の長さ）は、`frontend/src/sharedRules.test.ts` が Go のファイルを読んで画面の値と比べる（#331）。片方だけ変えると CI の frontend が落ちる。両方を同じ PR で変え、こうした決まりを新しく足したらこのテストにも足す。部屋のテーマの一覧はサーバーでは `model/unlocks.go` の `themeUnlocks` だけに置く
- ページで読み込んでよい場所（CSP）は `backend/csp.txt` に1行1つで書く。外のサイト（フォント・絵・通信先など）を新しく使うときは、ここに足さないと本番で止められる。e2e も同じファイルで確かめ、違反が1件でもあれば落ちる（#273）
  - スクリプトは自分のサイトだけ。HTML にスクリプトや `<style>` を直接書かない（React の `style={{}}` はよい）
- 画面のファイルのキャッシュは `backend/static.go` で決める（#356）。`index.html`・`sw.js` はキャッシュさせない、`/assets/`（名前に中身の印がある）は1年、`frontend/public` のほかのファイル（スライムの絵・アイコンなど）は1日。すぐ届かないと困るファイルを `public` に足すときは、`no-cache` の側に入れる。圧縮はサーバーではせず、本番は Render の手前（Cloudflare）が brotli でしている。止まっていないかは Deploy check が見る
- `/api/` の下で道がない・メソッドが合わないときは、JSON の 404 `not_found`・405 `method_not_allowed`（Allow 付き）を返す（`backend/static.go` の `mountAPIFallback`、#330）。main.go で API の道をすべて足したあと、`mountStatic` より前に呼ぶ。画面のファイルは、拡張子のあるパス（`.gif`・`.webmanifest` など）でファイルがなければ 404、拡張子のないパス（画面の行き先）には `index.html` を返す
  - 失敗例（#330）: どの道でもないリクエストに `index.html` が 200 で返っていたので、API の打ちまちがいが「JSON が読めない」になり、本番確認も絵が配られていなくても通っていた
- 外の CSS（Google Fonts など）は `frontend/index.html` の `<link>` で読む。CSS の `@import url(...)` にしない。`@import` だと「アプリの CSS → 外の CSS → フォント本体」と順番に待ち、最初の表示が遅れる（#296）。`Press Start 2P` は `text=` で数字と記号だけに絞っているので、ほかの英字を数字の字で出すときはそこに足す

## 通知用の Service Worker（#350）

- Android の Chrome は Service Worker からでないと通知が出せないので、`frontend/public/sw.js` を `/sw.js`（scope `/`）で登録している（`lib/notify.ts` の `registerNotificationWorker`、`main.tsx`）
- **sw.js に `fetch` を受ける処理や、画面のファイルの取りおき（キャッシュ）を足さない。** Service Worker は一度入ると端末に残るので、取りおきを始めると古い画面が出つづけ、本番を戻しても戻らなくなる
- やめるときも sw.js を消さない。中身を `self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', () => self.registration.unregister())` にして出すと、各端末で外れる
- `/sw.js` はサーバーがキャッシュさせずに返す（`backend/static.go`）。ためし用ページ（`/try/`）とデモでは登録しない（e2e だけデモに `?sw=1` を付けて登録を確かめる）

## 書かないもの

- ビルド結果（`dist`・`dist-demo`・`dist-try`）はコミットしない。`git add -A` の前に `git status` で入るファイルを見る
  - 失敗例（#190）: `.gitignore` に入る前のブランチで `git add -A` して、手元の `dist-try` が89ファイル入った
  - 失敗例（#222）: 12/24 の #14 で `dist-demo` が入り、あとから `.gitignore` に足しても消えずに残っていた。今は CI の frontend が `git ls-files` で見て、1つでもあれば落とす
- `git merge` のあとは、衝突が残っていないか（`<<<<<<<`）を確かめてからコミットする

- メールアドレス・トークンなどの秘密はリポジトリに書かない（管理者のメールアドレスは Render の環境変数 `ADMIN_EMAILS`）
- 元のスライムの絵（CC0）はそのまま使う。全身の服は着せない（頭の小物はよい）
