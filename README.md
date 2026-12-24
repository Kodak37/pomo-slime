# ポモスライム

ポモドーロタイマーで集中すると、スライムが育つWebアプリです。
25分集中するとコインがもらえ、コインでスライムにごはんをあげます。サボるとおなかがすいて、スライムは本当に弱っていきます。

**→ [pomo-slime.onrender.com](https://pomo-slime.onrender.com)**（無料プランのため、最初の表示に50秒ほどかかることがあります）

| 作業タブ | スライムの部屋 | ログ |
|---|---|---|
| ![作業タブ](docs/images/work.png) | ![スライムの部屋](docs/images/slime.png) | ![ログ](docs/images/log.png) |

<details><summary>部屋のテーマ（5種）とスマホ表示</summary>

| 桜の部屋 | 海辺 | 宇宙 | スマホ |
|---|---|---|---|
| ![桜の部屋](docs/images/theme-sakura.png) | ![海辺](docs/images/theme-ocean.png) | ![宇宙](docs/images/theme-night.png) | ![スマホ](docs/images/slime-mobile.png) |

</details>

---

## だれの、どんな課題を解くか

**先延ばし癖のある在宅ワーカー・学生**の「ポモドーロが続かない」という課題を解きます。ただ時間を計るだけのアプリと違い、「サボるとスライムが弱る」という続ける理由があります。方針の詳細は [docs/VISION.md](docs/VISION.md) にあります。

## 機能

- **ポモドーロタイマー**: 作業時間は5〜60分（25分がいちばんコインが多い）。別タブに移っても、リロードしても時間どおりに進み、終わると通知と音で知らせます。作業中はタイマーだけを表示し、スペースキーで開始・停止できます。
- **スライム育成**: コインでごはんをあげます。空腹度は時間とともに減り、5段階の状態で動きが変わります。
- **部屋づくり**: 家具7種、着せ替え（色7種＋帽子3種）、部屋のテーマ5種を用意しています。家具・アイコン・景色は、すべて自作のドット絵です。
- **ログ**: 12週間の記録マス、時間帯別・曜日別のグラフ、連続日数を見られます。
- **ミニゲーム**: 3種類あります。

---

## 工夫したところ

| やったこと | なぜ |
|---|---|
| **ポモドーロの開始をサーバーに記録し、時間が経たないと完了を受け付けない** | APIを直接叩いてコインを稼げると、「ごまかせない」という動機づけが壊れるため |
| **コインの増減を `SELECT ... FOR UPDATE` の行ロックで直列化** | 同時にリクエストが来ると報酬が二重に付く競合があった。並行リクエストのテストで再現し、直してから確認した |
| **空腹度は保存せず、読むときに経過時間から計算** | 以前は5分ごとに全員分を更新していたが、Renderの無料プランはサーバーが眠るので「見ていない間」に減らなかった |
| **連続ボーナスは「前回の完了から30分以内に開始」で判定** | 以前は累計回数で判定していて、「連続」になっていなかった |
| **タイマーは終了時刻を保存し、残り時間は毎回計算** | `setInterval` で1秒ずつ減らす方式では、別タブでブラウザに間引かれて遅れていた |
| **APIエラーはコード（`{"error":"not_enough_coins"}`）で返し、画面は日本語で出す** | 失敗しても何も起きないように見えていたため |
| **UIの色を役割ごとの10色に絞る**（地・線・文字／アクセント1色／状態2色） | 色が多くてごちゃつき、色に意味がなかったため |
| **家具・アイコン・アイテム・景色はすべて文字列のドット絵（1文字＝1ドット）** | 絵文字は端末ごとに見た目が変わり、形も変えられない。文字列にすると、形の崩れをテストで確かめられる |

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

仮のデータで全画面を触れます。`?theme=sakura` を付けると、そのテーマの部屋で始まります。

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
cd frontend && npm test                  # 計算・ドット絵の形
cd backend && TEST_DATABASE_URL="postgres://...?sslmode=disable" go test ./...   # 報酬・行ロック・入力チェック
```

## 環境変数

| 変数名 | 説明 |
|---|---|
| `DATABASE_URL` | PostgreSQL 接続文字列 |
| `SUPABASE_URL` | Supabase プロジェクト URL |
| `SUPABASE_ANON_KEY` | Supabase anon キー（公開可） |
| `PORT` | サーバーポート（デフォルト: 8080） |
| `RENDER_GIT_COMMIT` | Render が自動で設定。`/api/version` で返す |

## 開発の進め方

`feature/xxx` → `dev` → `main` の順に進めます。main への push で Render が自動デプロイします。作業ルールは [CLAUDE.md](CLAUDE.md) にあります。

## ライセンス

スライムの GIF: [cute-slime by zhengxiaoyao0716](https://zhengxiaoyao0716.itch.io/cute-slime)（CC0）。それ以外のドット絵（家具・アイコン・アイテム・部屋の景色）は、このリポジトリで作ったものです。
