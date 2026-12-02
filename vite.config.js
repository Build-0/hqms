import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// 建置時間戳，用於顯示版本 + 提示更新
const BUILD = new Date().toLocaleString('zh-TW', { timeZone: 'Asia/Hong_Kong', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).replace(/\//g, '-')

const BUILD_TS = Date.now()   // 比較新舊用：只有伺服器版本較新才提示更新

// 另外輸出 version.json，讓已開啟的手機 App 能偵測到新版本並提示更新
const versionFile = { name: 'version-file', generateBundle() { this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD, ts: BUILD_TS }) }) } }

export default defineConfig({
  plugins: [react(), versionFile],
  define: { __BUILD__: JSON.stringify(BUILD), __BUILD_TS__: JSON.stringify(BUILD_TS) },
  // 相對路徑：讓 build 出來的檔案放在 GitHub Pages 的子路徑（/repo名/）也能正常載入
  base: './',
})
