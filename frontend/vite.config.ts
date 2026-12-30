import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// ためし用ページ（--mode try）とデモ（--mode demo）は仮のデータで動くので、検索に出さない（#359）。
// 本物（ふつうのビルド）の HTML には足さない。canonical・og:url は本物（/）を指したまま
function noindexOutsideProduction(mode: string): Plugin {
  return {
    name: 'pomo-slime-noindex',
    transformIndexHtml() {
      if (mode !== 'try' && mode !== 'demo') return
      return [{ tag: 'meta', attrs: { name: 'robots', content: 'noindex' }, injectTo: 'head' }]
    },
  }
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), tailwindcss(), noindexOutsideProduction(mode)],
  server: {
    proxy: {
      '/api': 'http://localhost:8080',
    },
  },
}))
