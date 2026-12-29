
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const djangoOrigin = env.VITE_DJANGO_ORIGIN || 'http://127.0.0.1:8001'

  const proxy = Object.fromEntries(
    ['/accounts', '/api', '/media', '/static', '/users'].map((path) => [
      path,
      {
        target: djangoOrigin,
        changeOrigin: true,
      },
    ]),
  )

  return {
    plugins: [react()],
    server: {
      proxy,
    },
    preview: {
      proxy,
    },
  }
})
