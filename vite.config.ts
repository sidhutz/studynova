import bank from './backend/app/services/questions.json'
import { defineConfig,loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const configured=loadEnv(mode,'.','VITE_').VITE_STUDYNOVA_MODE
  const demo=configured?configured==='demo':mode==='demo'
  return {
  define: { __DEMO_QUESTIONS__: JSON.stringify(demo?bank:[]) },
  server: {
    port: mode==='localdb'||configured==='local'?5174:5173,
    strictPort: true,
    cors: false,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/backend/**', '**/*.sqlite3*'] },
    proxy: demo?{}:{ '/api/v1': { target: 'http://127.0.0.1:8000', changeOrigin: true } }
  }
}})
