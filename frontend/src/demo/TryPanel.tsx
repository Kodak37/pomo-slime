import { useState } from 'react'
import { FORM_BOOK } from '../art/slimeArt'
import { tryControls } from './mockServer'
import type { Clock } from './tryClock'

// ためし用ページ（/try、#184）の「ためすパネル」。
// タイマーを待ったり、何日も世話したりしなくても、アプリのどの状態でもすぐ見て触れるようにする。
// データはこのブラウザの中だけ（本番のサーバーとデータには一切さわらない）

/** 画面に「取り直して」と知らせる。アプリは見えるようになったときに取り直すので、その知らせを出す（#173） */
function refresh() {
  document.dispatchEvent(new Event('visibilitychange'))
}

const SPEEDS = [1, 10, 60] as const
const JUMPS = [
  { label: '+5分', ms: 5 * 60_000 },
  { label: '+30分', ms: 30 * 60_000 },
  { label: '+1日', ms: 24 * 60 * 60_000, nextDay: true },
]

export function TryPanel({ clock }: { clock: Clock }) {
  const [open, setOpen] = useState(false)
  const [, rerender] = useState(0)
  const s = tryControls.get()
  const act = (fn: () => void) => () => { fn(); refresh(); rerender(n => n + 1) }

  if (!open) {
    return (
      <button className="pixel-btn try-fab" onClick={() => setOpen(true)} aria-label="ためすパネルを開く">
        ためす{clock.speed() > 1 ? ` ×${clock.speed()}` : ''}
      </button>
    )
  }
  return (
    <div className="try-panel" role="dialog" aria-label="ためすパネル">
      <div className="try-head">
        <strong>ためすパネル</strong>
        <button className="try-close" onClick={() => setOpen(false)} aria-label="閉じる">✕</button>
      </div>
      <p className="try-note">ためし用のページです。データはこのブラウザの中だけで、読み込み直すと最初にもどります。</p>

      <div className="try-row">
        <span>時間の速さ</span>
        <div className="try-btns">
          {SPEEDS.map(v => (
            <button key={v} className={`try-btn ${clock.speed() === v ? 'is-on' : ''}`} onClick={act(() => clock.setSpeed(v))}>×{v}</button>
          ))}
        </div>
      </div>
      <p className="try-hint">×60 なら、25分の集中が25秒、5分の休憩が5秒で終わります</p>

      <div className="try-row">
        <span>時間をすすめる</span>
        <div className="try-btns">
          {JUMPS.map(j => (
            <button key={j.label} className="try-btn" onClick={act(() => { clock.jump(j.ms); if (j.nextDay) tryControls.nextDay() })}>{j.label}</button>
          ))}
        </div>
      </div>

      <label className="try-row">
        <span>姿</span>
        <select value={s.form} onChange={e => act(() => tryControls.setForm(e.target.value))()}>
          {tryControls.forms.map(f => <option key={f} value={f}>{FORM_BOOK.find(b => b.form === f)?.name ?? f}</option>)}
        </select>
      </label>

      <label className="try-row">
        <span>おなか {s.hunger}</span>
        <input type="range" min={0} max={100} value={s.hunger} onChange={e => act(() => tryControls.setHunger(Number(e.target.value)))()} />
      </label>
      <label className="try-row">
        <span>ごきげん {s.mood}</span>
        <input type="range" min={0} max={100} value={s.mood} onChange={e => act(() => tryControls.setMood(Number(e.target.value)))()} />
      </label>

      <div className="try-row">
        <span>今日の集中 {s.todayCount}回（{s.todayMin}分）</span>
        <div className="try-btns">
          <button className="try-btn" onClick={act(() => tryControls.setToday(s.todayCount - 1))} aria-label="今日の集中を1回へらす">−</button>
          <button className="try-btn" onClick={act(() => tryControls.setToday(s.todayCount + 1))} aria-label="今日の集中を1回ふやす">＋</button>
        </div>
      </div>
      <p className="try-hint">3回でおきゃくさんが来ます</p>

      <div className="try-btns try-wide">
        <button className="try-btn" onClick={act(tryControls.openPet)}>休憩の触れ合いを開く</button>
        {/* #242: こちらで集中中にほかの端末で始めなおした・ほかの端末で集中中に「はじめる」を押した、を試す */}
        <button className="try-btn" onClick={act(tryControls.startElsewhere)}>ほかの端末で集中を始める</button>
        <button className="try-btn" onClick={act(tryControls.seeAllForms)}>ずかんを全部見たことにする</button>
        <button className="try-btn" onClick={() => { localStorage.clear(); location.href = location.pathname }}>最初からやり直す</button>
      </div>
    </div>
  )
}
