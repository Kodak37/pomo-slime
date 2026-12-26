import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { ErrorBoundary } from './components/ErrorBoundary'
import { DemoCrash } from './demo/DemoCrash'

async function start() {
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
    </StrictMode>,
  )
}

start()
