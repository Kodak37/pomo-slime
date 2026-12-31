# .github/AGENTS.md — CI とスクショの決まり

リポジトリ全体の決まりは [`../AGENTS.md`](../AGENTS.md)。

- e2e（`scripts/e2e.mjs`）は、時間がたってから起きること・押したあとの見た目を変えたら、確かめる手順を足す（#206）
- e2e のブラウザの時計は、いつ動かしても同じ「水曜日の12時（日本時間）」から始める（`START`）。新しいブラウザは `newContext()` で開く（夜に動くと日付が変わって落ちる、#270）
- アクセシビリティ（`scripts/a11y.mjs`）は serious・critical と区切りの規則（moderate でも）で落とす。外す規則は `DISABLED` に理由を書く（#283・#287）
- README に使う画面は `scripts/screenshots.mjs` の `README_SHOTS`
- Deploy check が赤くなったら、本番を revert する
