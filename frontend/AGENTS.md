# frontend/AGENTS.md — 画面の決まり

リポジトリ全体の決まりは [`../AGENTS.md`](../AGENTS.md)。

## 見た目

- 本文・ボタンは Noto Sans JP。ドット調の字（Press Start 2P・DotGothic16）は数字とタイトルだけ
- ドット絵はスライムと部屋の世界（家具・小物・アイコン）だけ。すべてこのアプリ専用の自作の絵（`src/art/`）にし、既製の絵文字を UI のアイコンに使わない
- 絵を拡大縮小や縦横の伸び縮みでごまかさない（窓など伸びて自然なものは例外）
- 色は役割ごとに数を絞る。新しい色を足す前に `docs/VISION.md` の配色ルールに当てはまるか確かめる。文字の色は `src/index.css` の役割の色を使い、地とのコントラスト 4.5 以上を保つ
- 名前を付けたものは名前どおりの中身にする（部屋のテーマなら色だけでなく部屋そのものを変える）
- 集中中はタイマーだけにして、スライムは見せない
- スライムの姿ごとの絵は `scripts/gen_slime_forms.py`、画面で使う1枚絵（`public/slime/sprites/`）は `scripts/gen_slime_sprites.py` が作る。手で描きかえず、スクリプトを直して流し直す

## 画面を変えたとき

- README の絵も撮り直す（`bash scripts/readme-images.sh`。ブラウザを入れられないときは PR に `readme-images` ラベル、#268）
- 止まった画面だけでなく、押したあと・反応している間・休憩中の見た目もスクショで見る（`.github/scripts/screenshots.mjs` の `click`・`clickSelector`・`motion`）
- 見た目を変えたら、育ちの姿・様子の姿（はらぺこなど）・帽子ありをそれぞれ1枚は見る（`?form=`・`?outfit=`・`?look=`）。スマホの幅で、文字のあふれ・ふきだしや帽子の隠れも見る
- タイマーや日をまたぐ動きは、ためし用ページ（`/try/`。手元では `npm run build:try` → `npx vite preview --outDir dist-try --base /try/`）で動かして確かめる
- 画面の中身は `<main>` の中、上の帯は `<header>`、タブなどの並びは `<nav aria-label="…">`（2つ以上なら別の名前）。`aria-label` は役割のある要素に付け、見えている文字を頭に入れる。新しい画面は `.github/scripts/a11y.mjs` の `SCREENS` に足す（#283・#287）

## ためし用ページ・デモ

- `--mode try`・`--mode demo` のビルドだけ `vite.config.ts` が `noindex` を足す。本物のページには付けず、`canonical`・`og:url` は本物（`/`）を指したまま。`public/robots.txt` で `/try/` を止めない（止めると noindex が読まれない、#359）

## 日付と時刻

- 日の区切り（今日・連続・週・月）は日本時間。`src/lib/logStats.ts` の `dayKey`・`jstStartOfDay`・`periodStart` を使い、`getDate()`・`setHours(0, 0, 0, 0)` で端末の日付を使わない。時間帯・曜日のグラフと時刻の表示だけは端末の時刻のまま（#344）

## 依存の版

- 道具は小さくこまめに上げる。メジャーを飛ばして一度に上げない（#290）
- `package.json` の下限は lock に入っている版にそろえる
- `@types/node` のメジャーは実際に動かす Node（`Dockerfile` と CI の `node-version`）に合わせ、上げるときは Node と同じ PR で上げる。`.ncurc.json` の `reject` で外している
- TypeScript は 7。6 までの JavaScript の API（`ts.createProgram` など）が無いので、`typescript` を読み込む道具を足すときは 7 で動くかを先に確かめる。lock から OS ごとの `@typescript/typescript-*` を消さない（#292）
- テストで `node:fs` などを使うときは、ファイルの頭に `/// <reference types="node" />` を書く（vitest 5 は node の型を自動で入れない）

## lint

- `npm run lint`（oxlint）の指摘は warning も0件に保つ（#293）
- React の規則を `.oxlintrc.json` で規則ごと切らない。まず直す。直せない行だけ `// oxlint-disable-next-line 規則 -- 理由` で外す

## 外のファイル・通知

- 外の CSS（Google Fonts など）は `index.html` の `<link>` で読み、CSS の `@import url(...)` にしない（最初の表示が遅れる、#296）。`Press Start 2P` は `text=` で使う字だけに絞っているので、新しい字を出すときはそこに足す
- 外のサイトを新しく使うときは `backend/csp.txt` に足す（足さないと本番で止められる、#273）。HTML にスクリプトや `<style>` を直接書かない（React の `style={{}}` はよい）
- `public/sw.js`（通知用、#350）に `fetch` を受ける処理や、画面のファイルの取りおきを足さない。一度入ると端末に残り、本番を戻しても古い画面が出つづける。やめるときも消さず、`skipWaiting` して `unregister` する中身にして出す
- すぐ届かないと困るファイルを `public` に足すときは、`backend/static.go` のキャッシュさせない側に入れる
