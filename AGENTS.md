# AGENTS.md

Claude Code・Codex など、どのエージェントでも読む決まり。コードを読めば分かること（機能・API・技術スタック）は書かない。
場所ごとの決まりは下の階層の `AGENTS.md` にある（`frontend/`・`backend/`・`.github/`）。方針と優先順位は [`docs/VISION.md`](docs/VISION.md)。

## このアプリ

集中（ポモドーロ）1回がスライムの世話1回になる Web アプリ。始める前に世話（ごはん・あそぶ・トレーニング）を選び、最後まで集中するとその世話がされる。

- 機能を足す・直す前に、`docs/VISION.md` の「このアプリが与える価値」に効くかを確かめる。効かないものは作らない
- 方針を変えるときは `docs/VISION.md` の変更を同じ PR に入れ、理由を書く
- 文言は日本語。アプリの中の言葉は、子どもでも読めるやさしい言い方にする

## 進め方

1. `dev` から `fix/…`・`feat/…`・`docs/…`・`chore/…` を切り、`dev` へ PR。1つの Issue に1つの PR
2. PR のタイトルは頭に `feat:`・`fix:`・`chore:`・`docs:`・`style:` を付ける（squash でそのままコミットになる）。説明には Before / After と「なぜこう直したか」を書く
3. CI が通り、PR のスクショ（`docs/pr-screenshots.md`）で変えた画面の after を見てから squash マージ
4. `dev` → `main` のリリース PR を merge コミットでマージする。`main` に入ると Render が本番に出す
5. Actions の Deploy check が通ったかを見る。本番が壊れたら、すぐ revert してから原因を調べる
6. Issue を閉じる。`main`・`dev`・`pr-screenshots` 以外の作業ブランチは残さない（#243）

CI の中身は `.github/workflows/ci.yml`。手元で同じことをする:

```bash
cd frontend && npm ci && npm run lint && npm test && npm run build && npm run build:try
cd frontend && npm audit --omit=dev --audit-level=high && npm audit --audit-level=critical
cd backend && go vet ./... && go run honnef.co/go/tools/cmd/staticcheck@v0.8.2 ./... && gofmt -l . && go test ./...
cd backend && go run golang.org/x/vuln/cmd/govulncheck@v1.11.0 ./...
```

DB を使う Go のテストは `TEST_DATABASE_URL` があるときだけ動く。

## どこでも守ること

- サーバーと画面の両方に同じ値を書く決まり（解放・育ちの境目・おなかの減り方など）は、両方を同じ PR で変える。`frontend/src/sharedRules.test.ts` が Go のファイルと比べる。新しく足したらこのテストにも足す（#331）
- ビルド結果（`dist`・`dist-demo`・`dist-try`）はコミットしない。`git add -A` の前に `git status` を見る（CI の frontend が落とす）
- `git merge` のあとは `<<<<<<<` が残っていないか確かめてからコミットする
- メールアドレス・トークンなどの秘密はリポジトリに書かない（管理者のメールアドレスは Render の環境変数 `ADMIN_EMAILS`）
- 元のスライムの絵（CC0）はそのまま使う。全身の服は着せない（頭の小物はよい）

## 持ち主の頼みで動くエージェントだけ（HOTL）

持ち主の Kodak から任されて動くエージェント向け。ほかの人がこのリポジトリで開いたセッションには当てはまらない。

- 直す・作るかどうかを Kodak に聞かない。決めて進め、何をしたかをあとで見られるようにする。選択肢を並べて選ばせない
- 先に聞くのは2つだけ: お金がかかること（有料のサービス・プラン）と、本番 DB のデータを消す・壊すこと（列を落とすことも）
- 全体の進み具合は Issue #12 にまとめ、作業のたびに更新する。Kodak に聞きたいことも #12 に並べ、答えは待たずに進める
- Kodak の声（使ってみての感想・バグ）は Issue にしてから直す
- 報告のあとも止まらず次の Issue に進む。Issue が尽きたら `docs/VISION.md` に照らしてアプリ全体を見直し、次の改善を Issue にする。やる価値のあるものが本当にないときだけ、その理由を #12 に書く
- Kodak に言われたこと・失敗から学んだことは、決まりとして1行でここ（場所ごとなら下の階層の `AGENTS.md`）に足す
