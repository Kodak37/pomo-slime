// タイマーまわりの計算。画面から切り離してテストできるようにしている（src/lib/timerMath.test.ts）

/** 作業時間ごとのコイン倍率。25分が最大で、1分ずれるごとに4%減り、20%で下げ止まる。
 *  サーバーの pomodoroReward（backend/model/slime.go）と同じ式にしておく */
export function coinMultiplier(min: number): number {
  const dev = Math.abs(min - 25)
  return Math.max(0.2, 1 - dev * 0.04)
}

/** 終了時刻までの残り秒数。切り上げなので、残り0.2秒でも「1秒」と表示し、0未満にはならない */
export function remainingSec(endAt: number, now: number = Date.now()): number {
  return Math.max(0, Math.ceil((endAt - now) / 1000))
}

/** 連続ボーナスのコイン。2回目から+2ずつ、最大+10（サーバーの streakBonus と同じ） */
export function streakBonus(streak: number): number {
  return Math.min(10, Math.max(0, (streak - 1) * 2))
}

/**
 * 休憩の終了時刻。作業の終了時刻から数えて、2つのタブで開いていても同じ値になるようにする（#239）。
 * 閉じていて大きく遅れて気づいたときだけ、今から数える
 */
export function breakEndFor(workEndAt: number, now: number, breakSec: number): number {
  return (now - workEndAt < 60_000 ? workEndAt : now) + breakSec * 1000
}
