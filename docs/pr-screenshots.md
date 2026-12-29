# PRのスクリーンショット

PRを開く・pushするたびに、GitHub Actions（`.github/workflows/pr-screenshots.yml`）が主要画面を撮ってPRにコメントします。

## 仕組み

1. フロントを **デモモード** でビルドする（`npm run build:demo`）
   - `.env.demo` の `VITE_DEMO=1` が効き、ログインと `/api/*` を仮データ（`src/demo/`）に差し替える
   - バックエンドもSupabaseもいらない
   - 本番ビルド（`npm run build`）では `import.meta.env.VITE_DEMO` の分岐ごと消えるので、デモ用コードは入らない
2. Playwright で画面を撮る（`.github/scripts/screenshots.mjs`）。PC幅とスマホ幅の2種類
3. マージ先（before）とこのPR（after）の両方を撮り、`pr-screenshots` ブランチの `pr-<番号>/<コミット>/` に置く
4. PRに表のコメントを付ける。pushのたびに同じコメントを上書き

## 手元でデモモードを見る

```bash
cd frontend
npm run build:demo
npx vite preview --outDir dist-demo
# ログイン前の画面は ?demo=logged-out を付けて開く
```

## 撮る画面を増やす

`.github/scripts/screenshots.mjs` の `SCREENS` に1行足す。仮データは `frontend/src/demo/mockServer.ts`。

## README の絵

README の絵（`docs/images/`）も同じしくみで撮る。`bash scripts/readme-images.sh` を実行するか、PR に `readme-images` ラベルを付ける（`.github/workflows/readme-images.yml` がそのブランチにコミットする）。撮る画面は `screenshots.mjs` の `README_SHOTS`（#268）。
