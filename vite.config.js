import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  base: '/local-health-fiscal-analysis/',
  define: {
    __BUILD_DATE__: JSON.stringify(
      new Date().toLocaleDateString('ko-KR', {
        year: 'numeric', month: '2-digit', day: '2-digit',
      })
    ),
  },
})
