# backend/AGENTS.md — サーバーの決まり

リポジトリ全体の決まりは [`../AGENTS.md`](../AGENTS.md)。

## Go の版

- `go.mod` の `go` と `Dockerfile` の `golang:…-alpine` は同じ版にし、同じ PR で上げる（CI は go.mod を読む、#224）
- 本番の土台（`Dockerfile` の Stage 3 の `alpine:3.xx`）は版を決めておき、`latest` にしない。サーバーは `app` ユーザーで動くので、`/app` の下にファイルを書く作りにしない（#280）

## 書き方

- API の返事は `handler.WriteJSON` で書く。`json.NewEncoder(w).Encode` を直接使わない（#248）
- DB から一覧を読んだら、`rows.Next()` のあとに `rows.Err()` を確かめる（#248）
- DB を使う `model` の関数は最初の引数に `ctx context.Context` を受け取り、`QueryContext`・`QueryRowContext`・`ExecContext`・`BeginTx(ctx, nil)` で呼ぶ。ハンドラーは `r.Context()` を渡し、エラーは `writeError(w, r, err)` で返す（CI が見る、#313）
- トランザクションの中では `tx.` だけを使い、`db.DB.` を呼ばない。同時接続は10本までなので、1つのリクエストが2本使うと詰まる（#310）
- 集中の開始などは DB の時計（`NOW()`）で記録している。比べる「今」も同じ SQL の `NOW()` を使い、`time.Now()` を混ぜない（`TestModelUsesDBClock`、#343）
- 人が送る文字列・数は、DB に入れる前に確かめて 400 `invalid_input` で断る（NUL・32ビットを超える id など、#326）。本人が打たないもの（User-Agent など）は断らず直して保存する
- 同じ人の同時のリクエストを順番にするロックは、行がまだない人にも効くもの（`pg_advisory_xact_lock(種類の番号, hashtext(user_id))`）にする。`SELECT ... FOR UPDATE` は行がない人に効かない。テストは `model/concurrency_test.go` の `concurrently` で、行がある人とない人の両方を見る（#333）
- スライムの行がまだない人には、読む道は初めの値を返し、書く道は 404 `not_found` で断って何も保存しない。新しい道を足したら `model/no_slime_test.go` にも足す（#342）

## 起動・止め方・移行

- 起動時の移行（`db/db.go` の `migrate`）は足りないものだけを流す。新しい列は `migrateColumns`、索引は `migrateIndexes`、制約は `migrateConstraints` に1行足す。毎回 `ALTER TABLE` を流す形に戻さない（デプロイのたびに表のロック待ちになる、#329）
- DB の列は落とさない（本番のデータを壊すので、落とすときは持ち主に先に聞く）
- 止め方は `server.go` の `runServer`。`ListenAndServe` を直接呼んで `Shutdown` を別の goroutine に任せる形に戻さない（処理中の返事が切れる、#323）。待ち時間は `/api/` の上限より長く、Render の30秒より短く（`TestShutdownGraceFitsRender`、#324）
- ログインの鍵（JWKS）は `handler.InitAuth` が取る。`keyfunc.NewDefault` に戻さない（最初の取得の失敗を見のがす）。ログインが動くかは `/api/slime` の 401 ではなく `/api/health` で見る（#324）

## 配信

- ページで読み込んでよい場所（CSP）は `csp.txt` に1行1つ。e2e も同じファイルで確かめる（#273）
- 画面のファイルのキャッシュは `static.go` で決める。`index.html`・`sw.js` はキャッシュさせない、`/assets/` は1年、`public` のほかは1日。圧縮はサーバーではしない（Render の手前の Cloudflare がする、#356）
- `/api/` の下の無い道・合わないメソッドは JSON の 404・405 を返す（`mountAPIFallback`）。`main.go` で API の道をすべて足したあと、`mountStatic` より前に呼ぶ（#330）
- `/try/` の返事には `X-Robots-Tag: noindex` を付ける（#359）
