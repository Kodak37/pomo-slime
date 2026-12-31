# ポモドーロ × スライム育成アプリ

## プロジェクト概要

方針・優先順位は [`docs/VISION.md`](docs/VISION.md)。改善の判断はこれに照らす。
作業の進め方・マージ前の確認は [`AGENTS.md`](AGENTS.md)（エージェントはまずこれを読む）。

集中（ポモドーロ）1回がスライムの世話1回になるWebアプリ。始める前に世話（ごはん・あそぶ・トレーニング）を選び、最後まで集中するとその世話がされる。たまごっちのように世話を楽しみ、その手段が集中になっている（docs/VISION.md、2026-12-24 23時の見直し）。
2026-12-24 にアプリの価値から見直し、コイン・ごはん選び・ミニゲーム・家具ショップをやめた（docs/VISION.md）。
タスクバーヒーローのようにながら作業で楽しめるコンセプト。

## 実装済みの機能（2026-12-26 時点。詳しくは README.md・docs/VISION.md）

- [x] ポモドーロタイマー（5〜60分。終了時刻で計算・通知・音・スペースキー。通知は Android の Chrome でも Service Worker から出す、#350）
- [x] 世話を選んで集中する（ごはん・あそぶ・トレーニング）。最後まで集中するとその世話がされる
- [x] おなか・ごきげん（時間で穏やかに減る。空っぽに近いと「はらぺこ」「とけちゃった」「しょんぼり」の姿）
- [x] 育ちの姿（直近7日間の世話の量と内訳で決まる、#139）と、次に起きることの表示（#137）
- [x] スライムずかん（見た姿・会ったおきゃくさん）
- [x] おきゃくさん（その日に合わせて75分集中すると、その日だけ部屋に来る、#136・#265）
- [x] 休憩中の触れ合い（なでる・話しかける）
- [x] 着せ替え（からだの色・頭の星の色・帽子を別々に）・家具・部屋テーマ（集中した量で解放。25分で1回分、#265）
- [x] きろく（12週間の記録マス・世話の内訳・時間帯/曜日）
- [x] ひとこと送る（感想・不具合。管理者は「とどいた声」で見られる、#154）
- [x] 初めての案内・効果音・スライム名前変更

## 技術スタック

| 役割 | 技術 |
|---|---|
| フロントエンド | React + TypeScript + Vite |
| スタイル | CSS変数のデザイントークン（`src/index.css`）。Tailwind も入っているが、主に素のCSS |
| バックエンド | Go（REST API） |
| DB | Supabase の PostgreSQL（`lib/pq` ドライバ） |
| 認証 | Supabase Auth（フロント: supabase-js / バック: JWT検証） |
| 通信 | REST API |
| デプロイ | Render（Dockerマルチステージビルド） |
| CI | GitHub Actions（`.github/workflows/ci.yml`） |

## ディレクトリ構成

```
pomo-slime/
├── backend/
│   ├── main.go           # ルーティング・PORT対応
│   ├── static.go         # フロントの配信（/assets/ と拡張子のあるファイルの欠けは404 #150・#330、index.html はキャッシュしない、ほかの絵などは1日 #356）。/api/ の無い道は JSON の 404・405（#330）
│   ├── handler/          # APIハンドラー（auth・slime・feedback など）
│   ├── model/            # care.go（世話・育ち・姿）、guest.go（おきゃくさん）、feedback.go など
│   └── db/db.go          # スキーマ（何度流しても安全な CREATE/ALTER ... IF NOT EXISTS）
├── frontend/
│   ├── public/slime/     # スライムの GIF（CC0）、forms/（姿ごとの絵）、sprites/（全コマを並べた1枚絵）
│   ├── src/
│   │   ├── components/   # SlimeRoom（部屋・HUD・おきゃくさん）、PomodoroTimer、SlimeBook（ずかん）、Wardrobe、PomodoroLog、Settings、Feedback など
│   │   ├── art/          # 自作の文字列ドット絵（家具・アイコン・景色・おきゃくさん）とスライムの絵の対応
│   │   ├── lib/          # 計算（care.ts の育ち・ヒント、hunger、timerMath など）
│   │   ├── demo/         # デモモードの仮サーバー（mockServer.ts。?form= ?today= などで状態を変えられる）
│   │   └── App.tsx
│   └── package.json
├── scripts/              # gen_slime_forms.py（姿の絵）、gen_slime_sprites.py（1枚絵）
├── .github/              # CI・スクショCI（scripts/screenshots.mjs）・本番確認・keep-alive
├── docs/VISION.md        # 方針
├── Dockerfile            # マルチステージビルド（Node→Go→Alpine）
├── render.yaml           # Render設定
└── CLAUDE.md
```

## Git ルール

### ブランチ構成

```
main        → 動く状態のみ
dev         → 開発作業場（PRはまずここへ）
fix/xxx・feat/xxx・docs/xxx → 1つの Issue ごとに切る
```

### 現在のブランチ状態

- `main` — デプロイ対象（push すると Render が自動デプロイ）
- `dev` — 開発作業場（PRはまずここへ）

### コミットメッセージ

```
feat: 機能追加
fix:  バグ修正
chore: セットアップ・設定変更
style: UIの見た目調整
```

## 開発の進め方

1. `dev` から `fix/…`・`feat/…` を切り、`dev` へ PR（スクショを見てから squash マージ）
2. `dev` → `main` のリリース PR をマージ → Render が自動デプロイ
3. くわしくは [`AGENTS.md`](AGENTS.md)

main / dev への push と PR で CI（GitHub Actions）が自動実行される:
- frontend: ビルド結果がコミットされていないか（#222）→ `npm ci` → oxlint → vitest → `tsc + vite build`
- backend: `go build` → `go vet` → gofmt チェック → `go test`
- audit: `npm audit --omit=dev --audit-level=high`・`govulncheck ./...`（依存ライブラリの穴、#216）

## APIエンドポイント（実装済み）

```
GET  /api/slime              スライムの状態取得（姿 form・育ち growth・おきゃくさん guest・ずかん seenForms/seenGuests・進行中の回 pomodoroStartedAt/pomodoroPlannedMin など）
PUT  /api/slime/name         名前変更
POST /api/pomodoro/start     ポモドーロ開始（サーバーが開始時刻を記録。進行中でも上書きするので、ほかの端末で集中中なら画面側で確かめる、#242）
POST /api/pomodoro/done      ポモドーロ完了→選んだ世話がされる・回数+1・集中した分を足す（解放は GET /api/slime の unlocks）
POST /api/pomodoro/cancel    途中でやめた回の開始の記録を消す {startedAt}（その画面で始めた回と同じときだけ、#328）
POST /api/pet                休憩中の触れ合い（集中を終えて10分のうち・次の集中を始めていないときだけ・数回まで、#328）
GET  /api/logs               ポモドーロ履歴（新しい1000件まで）
GET  /api/logs/summary       これまでの記録の合計（回数・分・世話ごとの回数）。きろくの「全期間」で使う（#253）
GET  /api/outfits            着せ替え一覧
POST /api/outfits/{id}/equip 着せ替え装備（以前買ったものか、集中した量で解放されたもの）
GET  /api/look               見た目（からだの色・頭の星の色・あたま、#121）
PUT  /api/look               見た目を決める {body, star, hat}（outfits の id。star/hat は 0 で「もとのまま／なし」）
GET  /api/room               部屋テーマ取得
PUT  /api/room               部屋テーマ変更
POST /api/feedback           ひとこと送る（感想・不具合。1時間5件・1日20件まで）
GET  /api/admin/feedback     届いた声の一覧（環境変数 ADMIN_EMAILS の人だけ）
POST /api/admin/feedback/{id}/done  届いた声に「対応した」の印
```

## デザイン方針（v3、2026-12-24。詳しくは docs/VISION.md）

- **文字**: 本文・ボタンは Noto Sans JP。ドット調（Press Start 2P / DotGothic16）は数字とタイトルだけ
- **ドット絵**: スライムと部屋の世界（家具・小物・アイコン）だけ。すべて自作の文字列ドット絵（`frontend/src/art/`）
- **画面**: ホーム（部屋＋「はじめる」）／きろく／せってい。集中中はタイマーだけにして、スライムは見せない
- **スライムアセット**: CC0ライセンスの cute-slime（itch.io: zhengxiaoyao0716）
  - 色変更は CSS `hue-rotate()` フィルターで実現（ベースHue: 200°）
  - 元の GIF: idle（待機）、jump（ごきげん・反応したとき）、move（ごきげんで歩く）
  - 状態ごとの絵（とけた・はらぺこ・ぽっちゃり・ひきしまった・しょんぼり）は `scripts/gen_slime_forms.py` が元の GIF を変形して作る。表情（目と口）も姿ごとに描きかえる（#103）
  - 画面では GIF ではなく、全コマを並べた1枚絵（`public/slime/sprites/`、`scripts/gen_slime_sprites.py` が作る）を `SlimeFigure` が1コマずつ出す。帽子をコマごとの頭の高さに合わせて動かすため（#97）
- **スライムの姿**: 直近7日間の世話で育ちの姿が決まり（`calcGrowth`）、おなか・ごきげんが空っぽに近いときはその様子が優先される（`calcForm`）。どちらも `backend/model/care.go`。詳しくは docs/VISION.md

## デプロイ（Render）

- GitHub: `https://github.com/Kodak37/pomo-slime.git`
- **Renderデプロイ手順**:
  1. https://render.com → New Web Service
  2. GitHubリポジトリ接続（Kodak37/pomo-slime）
  3. Runtime: Docker（自動検出）/ Branch: main
  4. Create → 5〜10分でビルド完了
- DB は Supabase（PostgreSQL）なので再デプロイでもデータは消えない

## TODO（作業再開時）

- [x] `dev` → `main` マージ＆プッシュ（2026-07-02 完了）
- [x] ログイン機能（Supabase Auth で実装済み）
- [x] DB揮発問題（Supabase の PostgreSQL へ移行して解消）
- [x] CI導入（GitHub Actions、2026-07-02）

## 将来の拡張（今は入れない）

- 見送ったもの・やめたものは docs/VISION.md の「見送ったもの」「やめたまま」にある（コイン・ミニゲーム・家具の自由配置など）
- サブスクリプションプラン、WebSocketによるリアルタイム更新

## 作業ルール（Kodakからの指摘・決めたこと）

Kodakから指摘や決定があったら、直したうえでここに追記する。日付と一言の理由を添える。

- 2026-12-24 HOTLで進める。Kodakに選択肢は出さず、自分で決めて実行し、結果を報告する（「本当に俺に一切の選択肢を与えず、全部やって欲しい」）
- 2026-12-24 事前に聞くのは2つだけ: お金がかかること（有料サービスの追加・プラン変更）と、本番DBのデータを消す・壊す変更
- 2026-12-24 1 Issue = 1 PR。CIとPRのスクショが通ったら dev にマージし、まとまったら main にマージしてよい。main マージ後は本番が正常に動くか確かめ、壊れていたら直ちに revert して報告する
- 2026-12-24 PR説明に「なぜこう直したか」を短く書く（面接でコードを全部説明できるようにするため）
- 2026-12-24 進み具合は Issue「【HOTL】進み具合まとめ」（#12）に集約し、作業のたびに更新する
- 2026-12-24 方針を変えるときは `docs/VISION.md` の変更を同じPRに含め、理由を書く
- 2026-12-24 報告を出したあとも止まらず、次のIssueに続けて進む。止まってよいのは、上の「事前に聞く2つ」を待つときと、手元のIssueが全部終わり、全体を見直して次の改善を起票し終えたときだけ（本番復旧の報告後に手を止めてしまい「なんで途中でやめたの？」と指摘された）
- 2026-12-24 Issueが尽きても終わりにしない。docs/VISION.md と照らしてアプリ全体を見直し、次の改善をIssueにして続ける。やる価値のあるものが本当にないときだけ、その理由を #12 に書く
- 2026-12-24 見た目は既製品の流用で済ませない。家具・アイコン・部屋の小物は、このアプリ専用のドット絵（SVG）で作る。拡大縮小や縦横の伸び縮みで形をごまかさない（窓など伸びて自然なものは例外）。既製の絵文字はUIのアイコンに使わない（「家具が家具に見えない」「アイコンがダサい」と指摘された）
- 2026-12-24 色は役割ごとに数を絞って使う。新しい色を足す前に、docs/VISION.md の配色ルールに当てはまるか確かめる（「色がごちゃついている」と指摘された）
- 2026-12-24 名前を付けたものは、名前どおりの中身にする（部屋のテーマが色を変えるだけだと指摘された）。床と壁の境目のように、見て分からない画面はスクショで確かめてから出す
- 2026-12-24 機能を足す・直す前に、docs/VISION.md の「このアプリが与える価値」（始める理由・始めやすさ・続いている実感）に効くかを確かめる。効かないものは作らない／やめる（「根本的にどういう価値を与えられるのかから考えて再構築して」と指摘された）
