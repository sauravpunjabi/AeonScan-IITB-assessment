import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  // Shell variables override .env files. The '' prefix reads everything, for this file only.
  const env = loadEnv(mode, process.cwd(), '')
  // HOST and PORT come from the evaluator. strictPort fails on a busy port instead of moving.
  const server = { host: env.HOST || '127.0.0.1', port: Number(env.PORT) || 5173, strictPort: true }

  return {
    plugins: [react(), tailwindcss()],
    // The API URL may arrive under any of these names; only these reach browser code.
    envPrefix: ['VITE_', 'REACT_APP_API_BASE_URL', 'API_BASE_URL'],
    server,
    preview: server,
  }
})
