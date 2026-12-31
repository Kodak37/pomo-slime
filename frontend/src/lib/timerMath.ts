// タイマーまわりの計算。画面から切り離してテストできるようにしている（src/lib/timerMath.test.ts）

/** 終了時刻までの残り秒数。切り上げなので、残り0.2秒でも「1秒」と表示し、0未満にはならない */
export function remainingSec(endAt: number, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((endAt - now) / 1000))
}

/**
 * 休憩の終了時刻。作業の終了時刻から数えて、2つのタブで開いていても同じ値になるようにする（#239）。
 * 閉じていて大きく遅れて気づいたときだけ、今から数える
 */
export function breakEndFor(workEndAt: number, now: number, breakSec: number): number {
  return (now - workEndAt < 60_000 ? workEndAt : now) + breakSec * 1000
}
