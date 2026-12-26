import { useState } from 'react'
import { isSoundOn, setSoundOn, playBeep } from '../lib/sound'
import { GOAL_MAX, GOAL_MIN, getDailyGoal, setDailyGoal } from '../lib/prefs'
import { FeedbackForm, FeedbackInbox } from './Feedback'

type Props = {
  onGoSlime: () => void
  onShowGuide: () => void
  onLogout: () => void
}

type Perm = NotificationPermission | 'unsupported'

function currentPermission(): Perm {
  return 'Notification' in window ? Notification.permission : 'unsupported'
}

// 設定タブ。きせかえ・家具・部屋はスライムの部屋の下のボタンに一本化したので、ここは「アプリの設定」だけ
export function Settings({ onGoSlime, onLogout, onShowGuide }: Props) {
  const [sound, setSound] = useState(isSoundOn)
  const [goal, setGoal]   = useState(getDailyGoal)

  function changeGoal(delta: number) {
    setDailyGoal(goal + delta)
    setGoal(getDailyGoal())
  }
  const [perm, setPerm] = useState<Perm>(currentPermission)

  function toggleSound() {
    const next = !sound
    setSound(next)
    setSoundOn(next)
    if (next) playBeep() // ONにしたら、どんな音か確かめられるように鳴らす
  }

  async function askPermission() {
    if (!('Notification' in window)) return
    setPerm(await Notification.requestPermission())
  }

  const permText: Record<Perm, string> = {
    granted: '✓ オン',
    denied: 'ブロック中',
    default: 'まだ決めていない',
    unsupported: 'このブラウザでは使えません',
  }

  return (
    <div className="settings">
      <section className="pixel-box settings-card">
        <h2 className="settings-title">1日の目標</h2>
        <div className="settings-row">
          <div>
            <div className="settings-label">{goal} 回</div>
            <div className="settings-help">作業タブの「今日」に、この数だけトマトの枠が出ます</div>
          </div>
          <div className="settings-stepper">
            <button onClick={() => changeGoal(-1)} disabled={goal <= GOAL_MIN} className="pixel-btn btn-ghost btn-step" aria-label="1回へらす">－</button>
            <button onClick={() => changeGoal(1)} disabled={goal >= GOAL_MAX} className="pixel-btn btn-ghost btn-step" aria-label="1回ふやす">＋</button>
          </div>
        </div>
      </section>

      <section className="pixel-box settings-card">
        <h2 className="settings-title">タイマーが終わったとき</h2>

        <div className="settings-row">
          <div>
            <div className="settings-label">音を鳴らす</div>
            <div className="settings-help">ボタンや世話の効果音と、集中が終わったときの音。集中中は鳴りません</div>
          </div>
          <button onClick={toggleSound} className={`pixel-btn settings-switch${sound ? ' is-on' : ''}`} aria-pressed={sound}>
            {sound ? 'ON' : 'OFF'}
          </button>
        </div>

        <div className="settings-row">
          <div>
            <div className="settings-label">ブラウザの通知</div>
            <div className="settings-help">
              {perm === 'denied'
                ? 'ブラウザのアドレスバー左のアイコンから許可できます'
                : '別のタブを見ていても気づけます'}
            </div>
          </div>
          {perm === 'default'
            ? <button onClick={askPermission} className="pixel-btn settings-switch">許可する</button>
            : <span className={`settings-state${perm === 'granted' ? ' is-on' : ''}`}>{permText[perm]}</span>}
        </div>
      </section>

      <section className="pixel-box settings-card">
        <h2 className="settings-title">スライムと部屋</h2>
        <div className="settings-row">
          <div className="settings-help">きせかえと部屋のテーマは、ホームの部屋の下のボタンから変えられます。家具は集中した回数で増えます。名前は部屋の左上の ✏️ から変えられます</div>
          <button onClick={onGoSlime} className="pixel-btn settings-switch">ホームへ</button>
        </div>
      </section>

      <section className="pixel-box settings-card">
        <h2 className="settings-title">使い方</h2>
        <div className="settings-row">
          <div className="settings-help">はじめに出た3枚の案内を、もう一度見られます</div>
          <button onClick={onShowGuide} className="pixel-btn settings-switch">見る</button>
        </div>
      </section>

      <FeedbackForm />
      <FeedbackInbox />

      <section className="pixel-box settings-card">
        <h2 className="settings-title">アカウント</h2>
        <div className="settings-row">
          <div className="settings-help">ログアウトしても、スライムと記録は消えません</div>
          <button onClick={onLogout} className="pixel-btn settings-switch">ログアウト</button>
        </div>
      </section>
    </div>
  )
}
