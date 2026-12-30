import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { DemoCrash } from './demo/DemoCrash'

async function start() {
  // ためし用ページ（/try、VITE_TRY=1、#184）: 時間を早送りできる時計にし、保存する値を本番と分ける。
  // 仮データより先に入れる（仮データの「○分前」も、この時計で決まるように）。
  // スクショCIのデモでは ?try=1 で同じパネルを出す
  let tryPanel: ReactNode = null
  if (import.meta.env.VITE_TRY === '1' || (import.meta.env.VITE_DEMO === '1' && new URLSearchParams(location.search).has('try'))) {
    const { installTryClock, isolateStorage } = await import('./demo/tryClock')
    // 本番と同じドメインに置く /try だけ、保存する値を分ける（スクショCIのデモは別の場所で動くので分けない）
    // 保存できないブラウザ（#347）では分けられないが、ページは開く
    if (import.meta.env.VITE_TRY === '1') { try { isolateStorage() } catch { /* 保存できない */ } }
    const clock = installTryClock()
    const { TryPanel } = await import('./demo/TryPanel')
    tryPanel = <TryPanel clock={clock} />
  }
  // デモモード（VITE_DEMO=1）は /api/* を仮データで返す。本番ビルドではこの分岐ごと消える。
  if (import.meta.env.VITE_DEMO === '1') {
    const { installMockServer } = await import('./demo/mockServer')
    installMockServer()
  }
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <ErrorBoundary>
        {import.meta.env.VITE_DEMO === '1' && new URLSearchParams(location.search).get('crash') ? <DemoCrash /> : <App />}
      </ErrorBoundary>
      {tryPanel}
    </StrictMode>,
  )
}

start()
