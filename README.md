# ポモスライム

集中することが、そのままスライムの世話になるポモドーロタイマーです。
始める前に「ごはん・あそぶ・トレーニング」から世話を1つ選び、最後まで集中するとその世話がスライムに届きます。最近どんな世話をしたかで、スライムの姿が育っていきます。

**→ [pomo-slime.onrender.com](https://pomo-slime.onrender.com)**（無料プランのため、最初の表示に50秒ほどかかることがあります）

**→ ログインなしで触る: [pomo-slime.onrender.com/try/](https://pomo-slime.onrender.com/try/)**（ためし用ページ。データはブラウザの中だけで、時間の早送りや、姿・おなか・おきゃくさんの切り替えができます）

| ホーム | 集中中 | ずかん | きろく |
|---|---|---|---|
| ![ホーム](docs/images/home.png) | ![集中中](docs/images/focus.png) | ![ずかん](docs/images/book.png) | ![きろく](docs/images/log.png) |

<details><summary>育った姿・おきゃくさん・休憩中・使い方・ログイン</summary>

| ムキムキ | ゴリゴリ | まんまるキング | おきゃくさん | 休憩中 |
|---|---|---|---|---|
| ![ムキムキ](docs/images/form-muscle.png) | ![ゴリゴリ](docs/images/form-gorigori.png) | ![まんまるキング](docs/images/form-king.png) | ![おきゃくさん](docs/images/guest.png) | ![休憩中](docs/images/break.png) |

| はじめての使い方 | ログイン |
|---|---|
| ![はじめての使い方](docs/images/onboarding.png) | ![ログイン](docs/images/login.png) |

</details>

---

## だれの、どんな課題を解くか

**先延ばし癖のある在宅ワーカー・学生**の「ポモドーロが続かない」という課題を解きます。時間を計るだけのアプリと違い、「スライムの世話をしたいから集中を始める」という理由があります。世話は集中を通してしかできないので、世話を楽しむほど集中が増えます。方針の詳細は [docs/VISION.md](docs/VISION.md) にあります。

## 遊び方

1. **世話を選んで集中する**: ごはん・あそぶ・トレーニングから1つ選んで始めます（前回と同じものが最初から選ばれています）。最後まで集中すると、その世話がされます。集中中はタイマーだけを表示して、作業の邪魔をしません
2. **最近の世話で姿が育つ**: 直近7日間の世話の量と内訳で、ムキムキ・ぽっちゃり・ぴょんぴょん・まんまる、さらにゴリゴリ・どっしり・きらきら・まんまるキングへと育ちます。部屋には「トレーニングであと2回 →「ムキムキ」」のように次に起きることが出ます
3. **ずかんを埋める**: 見た姿は、ずかんに残ります。まだ見ていない姿は影とヒントだけ見えます
4. **その日に合わせて75分（25分×3回）集中すると、おきゃくさんが来る**: ことり・ねこなど6種のどれかが、その日だけ部屋に来ます。会ったおきゃくさんもずかんに残ります
5. **休憩中だけ、軽く触れ合える**: なでる・話しかけると反応します。休憩が延びないよう、休憩中に数回までです
6. **放っておくと弱るが、穏やかに**: おなか・ごきげんは時間で減り、空っぽになると「はらぺこ」「とけちゃった」の姿になります。いなくなることはなく、世話をすればすぐ戻ります

ほかに、着せ替え（からだの色・頭の星の色・帽子）、部屋のテーマ5種、集中した量（25分で1回分）で増える家具、12週間の記録マス、アプリから感想や不具合を送れる「ひとこと送る」があります。家具・アイコン・景色・おきゃくさんは、すべて自作のドット絵です。

---

## 工夫したところ

| やったこと | なぜ |
|---|---|
| **集中の開始をサーバーに記録し、時間が経たないと完了を受け付けない** | APIを直接叩いて世話を稼げると、「実際に集中したことからだけ世話が起きる」が壊れるため |
| **育ちの姿は、集中の記録（`pomodoro_logs`）から毎回SQLで数える**。今日の1分は7点、6日前は1点と古い日ほど軽くし、集中した分に比例させる（#265） | 姿のための集計テーブルを持たないので、記録とずれない。単純に7日分を足すと、まとめてやった分が7日後に一度に抜けて、理由が見えないまま姿が落ちるため |
| **おきゃくさんは、ユーザーと日本時間の日付から決める** | 同じ日に何度開いても同じおきゃくさんになり、日ごとの記録をDBに持たずに済む。前の日に来たおきゃくさんと同じにならないようにもしている（前の日がずらした日でも重ならない、#335） |
| **更新や送信は `SELECT ... FOR UPDATE` の行ロックで直列化** | 同時にリクエストが来ると世話や回数が二重に付く競合があった。並行リクエストのテストで再現し、直してから確認した。「ひとこと送る」の回数制限（1時間5件・1日20件）も同じ方法で守る |
| **おなかは保存せず、読むときに経過時間から計算** | 以前は5分ごとに全員分を更新していたが、Renderの無料プランはサーバーが眠るので「見ていない間」に減らなかった |
| **タイマーは終了時刻を保存し、残り時間は毎回計算** | `setInterval` で1秒ずつ減らす方式では、別タブでブラウザに間引かれて遅れていた |
| **新しい版を出した後も、開きっぱなしのタブが固まらないようにした** | 古いタブが消えたファイルを取りに行くと、サーバーがHTMLを返して画面全体が消えていた。欠けたファイルは404にし、1回だけ自動で読み込みなおし、それでも失敗したら画面を消さずに知らせる |
| **家具・アイコン・景色・おきゃくさんはすべて文字列のドット絵（1文字＝1ドット）** | 絵文字は端末ごとに見た目が変わり、形も変えられない。文字列にすると、形の崩れをテストで確かめられる |
| **APIエラーはコード（`{"error":"too_many"}`）で返し、画面は日本語で出す** | 失敗しても何も起きないように見えていたため |

## しくみ

```mermaid
flowchart LR
  B[ブラウザ<br/>React + TypeScript] -- "REST（JWT）" --> G[Go API<br/>chi]
  B -- "ログイン（OAuth）" --> A[Supabase Auth]
  G -- "JWKSで署名を検証" --> A
  G -- "lib/pq" --> P[(Supabase<br/>PostgreSQL)]
  subgraph Render
    G
  end
```

```mermaid
flowchart LR
  PR[Pull Request] --> CI[CI: lint・テスト・ビルド<br/>Go: vet・gofmt・test（実DB）]
  PR --> SS[スクショCI: 全画面のbefore/afterをPRに貼る]
  CI --> DEV[dev] --> MAIN[main]
  MAIN --> R[Render 自動デプロイ]
  R --> DC[本番確認: 新しい版が動いているか・DBまで届くか]
  K[毎日 9:00 keep-alive] --> P[(Supabase)]
```

- **スクショCI**: PRごとに、デモモード（仮データ・ログインなし）で全画面を PC とスマホの幅で撮ります。マージ先との before/after をPRのコメントに貼ります。
- **本番確認**: mainにマージすると、Renderで新しいコミットが動き出したか（`/api/version`）を確かめます。あわせて、主要なURLとDBへの接続（`/api/health`）も確認します。
- **keep-alive**: Supabaseの無料プロジェクトは、使われないと一時停止します。そのため、毎日1回DBに軽いクエリを流しています（実際に止まったことがあるため）。

## 技術スタック

| 役割 | 技術 |
|---|---|
| フロントエンド | React 19 + TypeScript + Vite（画面ごとに分割読み込み） |
| 見た目 | CSS変数のデザイントークン、DotGothic16 / Press Start 2P、自作のドット絵（SVG） |
| バックエンド | Go（chi、lib/pq） |
| DB | Supabase の PostgreSQL |
| 認証 | Supabase Auth（Google / GitHub）。バックエンドは JWKS で JWT を検証 |
| テスト | Go: `go test`（実際の PostgreSQL で並行リクエストも検証）／ フロント: vitest |
| CI/CD | GitHub Actions、Render（Docker マルチステージビルド） |

---

## ローカルで動かす

### いちばん手軽: デモモード（DBもログインも不要）

```bash
cd frontend
npm install
npx vite --mode demo
```

仮のデータで全画面を触れます。`?theme=sakura` でそのテーマの部屋、`?form=gorigori` でその姿、`?today=3` でおきゃくさんが来ている状態から始まります。

### 本番と同じ構成

```bash
# バックエンド
cd backend
export DATABASE_URL="postgres://..."
export SUPABASE_URL="https://xxx.supabase.co"
export SUPABASE_ANON_KEY="..."
go run .

# フロントエンド（別のターミナル）
cd frontend
npm install
npm run dev
```

Docker でまとめて起動する場合:

```bash
docker build -t pomo-slime .
docker run -p 8080:8080 -e DATABASE_URL="postgres://..." -e SUPABASE_URL="https://xxx.supabase.co" -e SUPABASE_ANON_KEY="..." pomo-slime
```

### テスト

```bash
cd frontend && npm test                  # 育ちの計算・ドット絵の形・読み込みなおし
cd backend && TEST_DATABASE_URL="postgres://...?sslmode=disable" go test ./...   # 育ち・おきゃくさん・行ロック・回数制限・入力チェック
```

## 環境変数

| 変数名 | 説明 |
|---|---|
| `DATABASE_URL` | PostgreSQL 接続文字列 |
| `SUPABASE_URL` | Supabase プロジェクト URL |
| `SUPABASE_ANON_KEY` | Supabase anon キー（公開可） |
| `PORT` | サーバーポート（デフォルト: 8080） |
| `RENDER_GIT_COMMIT` | Render が自動で設定。`/api/version` で返す |
| `ADMIN_EMAILS` | 「とどいた声」（送られた感想・不具合の一覧）を見られる人のメールアドレス。カンマ区切り。未設定ならだれも見られない |

## 開発の進め方

`fix/xxx`・`feat/xxx` → `dev` → `main` の順に進めます。main への push で Render が自動デプロイします。作業の決まりは [AGENTS.md](AGENTS.md) にあります（Claude Code は `CLAUDE.md` から読み込みます）。

## ライセンス

スライムの GIF: [cute-slime by zhengxiaoyao0716](https://zhengxiaoyao0716.itch.io/cute-slime)（CC0）。育った姿は、その絵をもとにこのリポジトリで描き足したものです。それ以外のドット絵（家具・アイコン・アイテム・部屋の景色・おきゃくさん）も、このリポジトリで作ったものです。
