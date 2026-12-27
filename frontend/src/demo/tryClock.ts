// ためし用ページ（/try）専用の時計（#184）。Date を差しかえて、時間を早送りしたり先に進めたりできるようにする。
// タイマーの残り時間・おなかの減り方・休憩の触れ合える時間は、どれも Date.now() から計算しているので、これだけで全部が早く進む

export type Clock = {
  now(): number
  /** 1秒で何秒進むか（1 = ふつう） */
  speed(): number
  setSpeed(s: number): void
  /** 時計を ms だけ先に進める */
  jump(ms: number): void
}

export function createClock(realNow: () => number): Clock {
  let realBase = realNow()
  let fakeBase = realBase
  let rate = 1
  const now = () => fakeBase + (realNow() - realBase) * rate
  return {
    now,
    speed: () => rate,
    setSpeed(s) { fakeBase = now(); realBase = realNow(); rate = s },
    jump(ms) { fakeBase += ms },
  }
}

/** 画面全体の Date をこの時計で動かす。返した時計で速さを変える */
export function installTryClock(): Clock {
  const RealDate = Date
  const clock = createClock(() => RealDate.now())
  class TryDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(clock.now())
      else super(...(args as [number]))
    }
    static now() { return clock.now() }
  }
  globalThis.Date = TryDate as DateConstructor
  return clock
}

/** 本番のアプリと同じ場所（同じドメイン）にあるので、保存する値の名前に try: を付けて、本番のタイマーや設定と混ざらないようにする */
export function isolateStorage(storage: Storage = localStorage, prefix = 'try:') {
  const get = storage.getItem.bind(storage)
  const set = storage.setItem.bind(storage)
  const remove = storage.removeItem.bind(storage)
  storage.getItem = (k: string) => get(prefix + k)
  storage.setItem = (k: string, v: string) => set(prefix + k, v)
  storage.removeItem = (k: string) => remove(prefix + k)
}
