#!/usr/bin/env bash
# README の絵（docs/images/*.png）を、いまのデモの画面から撮り直す（#268）。
# 画面を変えたら実行して、docs/images/ の変更を同じ PR に入れる。
#
# 使い方（リポジトリのいちばん上で）: bash scripts/readme-images.sh
# 必要なもの: Node.js、Python 3 と Pillow（pip install pillow）。Playwright はこのスクリプトが用意する
#
# 撮る画面は .github/scripts/screenshots.mjs の README_SHOTS。PR のスクショと同じ撮り方・同じ仮データ（デモモード）を使う
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
TOOLS="$ROOT/.cache/readme-images"
OUT="$ROOT/docs/images"
PORT="${PORT:-4180}"

# Playwright は PR のスクショ（pr-screenshots.yml）と同じ版にする
PLAYWRIGHT_VERSION="$(sed -n 's/.*playwright@\([0-9.]*\).*/\1/p' "$ROOT/.github/workflows/pr-screenshots.yml" | head -1)"
mkdir -p "$TOOLS"
cp "$ROOT/.github/scripts/screenshots.mjs" "$TOOLS/"
if [ ! -d "$TOOLS/node_modules/playwright" ]; then
  (cd "$TOOLS" && npm init -y >/dev/null && npm install --no-save "playwright@$PLAYWRIGHT_VERSION")
fi
# CI（readme-images.yml）では PLAYWRIGHT_INSTALL_ARGS=--with-deps でブラウザに要るライブラリも入れる
(cd "$TOOLS" && npx playwright install ${PLAYWRIGHT_INSTALL_ARGS:-} chromium)

(cd "$ROOT/frontend" && npm ci && npm run build:demo)
(cd "$ROOT/frontend" && exec npx vite preview --outDir dist-demo --port "$PORT" --strictPort >/dev/null 2>&1) &
PREVIEW=$!
trap 'kill "$PREVIEW" 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do curl -fs "http://localhost:$PORT/" >/dev/null && break; sleep 1; done

node "$TOOLS/screenshots.mjs" --readme "http://localhost:$PORT/" "$OUT" >/dev/null
# 色の数を減らしてファイルを小さくする（ドット絵なので見た目はほぼ変わらない）
python3 "$ROOT/.github/scripts/shrink_png.py" "$OUT"/*.png
echo "撮り直した: $OUT"
