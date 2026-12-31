// デモモードで ?crash=1 のとき、描画で失敗したときの画面を撮るためにわざと失敗させる
export function DemoCrash(): never {
  throw new Error('デモ: 描画の失敗')
}
