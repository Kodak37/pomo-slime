import { useMemo, useRef, useState } from 'react'
import { apiJson, notifyError } from '../lib/api'
import { Icon } from '../art/Icon'
import { slimeColorFilter } from '../lib/slimeColor'
import { MAX_LEVEL, SIZE, TURNS, group, hasMove, newBoard, tap, type Board } from '../lib/mergeGame'

// ミニゲーム「スライムあわせ」（#60）。休憩の5分で1〜2回遊べる長さ（15手）。
// ルールは lib/mergeGame.ts。コインはスコアをサーバーに送り、サーバーが計算して付与する（上限・クールダウンあり）

interface Props {
  onClose: () => void
  onReward: (coins: number) => void
}

// レベルごとの色と大きさ（大きいほど育ったスライム）。色はスライムの着せ替えと同じ作り方
const LEVEL_COLOR = ['', '#5ec8d8', '#4ade80', '#f2c84a', '#f08a3a', '#e8604c', '#a78bfa']
const LEVEL_SCALE = [0, 0.55, 0.65, 0.75, 0.85, 0.95, 1.05]

type Phase = 'intro' | 'playing' | 'claiming' | 'result'

export function MiniGame({ onClose, onReward }: Props) {
  const [phase, setPhase]   = useState<Phase>('intro')
  const [board, setBoard]   = useState<Board>(() => newBoard(Math.random))
  const [turns, setTurns]   = useState(TURNS)
  const [score, setScore]   = useState(0)
  const [pop, setPop]       = useState<{ text: string; key: number } | null>(null)
  const [hover, setHover]   = useState<[number, number] | null>(null)
  const [awarded, setAwarded] = useState(0)
  const claimingRef = useRef(false)

  // カーソルを合わせた群れを光らせる（どれがまとまるか分かるように）
  const highlighted = useMemo(() => {
    if (!hover) return new Set<string>()
    const g = group(board, hover[0], hover[1])
    return new Set(g.length >= 2 ? g.map(([y, x]) => `${y},${x}`) : [])
  }, [board, hover])

  function start() {
    claimingRef.current = false
    setBoard(newBoard(Math.random))
    setTurns(TURNS)
    setScore(0)
    setPhase('playing')
  }

  async function finish(finalScore: number) {
    if (claimingRef.current) return // 1回のゲームで請求は1回だけ
    claimingRef.current = true
    setPhase('claiming')
    try {
      const data = await apiJson<{ awarded: number }>('/api/minigame/reward', {
        method: 'POST',
        body: JSON.stringify({ game: 'merge', score: finalScore }),
      })
      setAwarded(typeof data.awarded === 'number' ? data.awarded : 0)
    } catch (e) {
      notifyError(e) // 続けて遊んだとき（クールダウン中）などは0枚。理由は通知で出す
      setAwarded(0)
    }
    setPhase('result')
  }

  function onCell(r: number, c: number) {
    if (phase !== 'playing') return
    const res = tap(board, r, c, Math.random)
    if (!res) return
    const nextScore = score + res.gained
    const nextTurns = turns - 1
    setBoard(res.board)
    setScore(nextScore)
    setTurns(nextTurns)
    setPop({ text: `+${res.gained}`, key: Date.now() })
    // 手がなくなるか、まとめられる所がなくなったら終わり
    if (nextTurns <= 0 || !hasMove(res.board)) finish(nextScore)
  }

  return (
    <div className="mg-overlay">
      <div className="pixel-box mg-box">
        <div className="mg-head">
          <span className="mg-title">スライムあわせ</span>
          <button onClick={onClose} className="pixel-btn btn-ghost mg-close">とじる</button>
        </div>

        {phase === 'intro' && (
          <div className="mg-intro">
            <p>同じ大きさでとなり合ったスライムを押すと、<b>1匹に合体して大きくなります</b>。</p>
            <p>たくさんまとめるほど、大きいスライムを作るほど点が高い。いちばん大きいスライムどうしを合わせると、点が2倍になって消えます。</p>
            <p>押せるのは<b>{TURNS}回</b>です。</p>
            <button onClick={start} className="pixel-btn timer-main">はじめる</button>
          </div>
        )}

        {(phase === 'playing' || phase === 'claiming') && (
          <>
            <div className="mg-stats">
              <span>のこり <b>{turns}</b> 回</span>
              <span className="mg-score">
                {score} 点
                {pop && <span key={pop.key} className="mg-pop">{pop.text}</span>}
              </span>
            </div>
            <div className="mg-board" style={{ gridTemplateColumns: `repeat(${SIZE}, 1fr)` }} onMouseLeave={() => setHover(null)}>
              {board.map((row, r) => row.map((lv, c) => (
                <button
                  key={`${r}-${c}`}
                  className={`mg-cell${highlighted.has(`${r},${c}`) ? ' is-hl' : ''}`}
                  onClick={() => onCell(r, c)}
                  onMouseEnter={() => setHover([r, c])}
                  aria-label={`レベル${lv}のスライム`}
                  disabled={phase !== 'playing'}
                >
                  <img src="/slime/idle.gif" alt="" draggable={false}
                    style={{ width: `${LEVEL_SCALE[lv] * 100}%`, filter: slimeColorFilter(LEVEL_COLOR[lv]) }} />
                  <span className="mg-lv">{lv === MAX_LEVEL ? '★' : lv}</span>
                </button>
              )))}
            </div>
          </>
        )}

        {phase === 'result' && (
          <div className="mg-result">
            <div className="mg-result-score">{score} 点</div>
            <div className="mg-result-coin"><Icon name="coin" size="1em" className="icon-inline" /> {awarded} コイン</div>
            <div className="mg-actions">
              <button onClick={() => { onReward(awarded); onClose() }} className="pixel-btn timer-main">うけとる</button>
              <button onClick={start} className="pixel-btn btn-ghost">もう一回</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
