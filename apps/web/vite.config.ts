import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'

import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'

const config = defineConfig({
  resolve: { tsconfigPaths: true },
  // Dev proxy: /api/* → backend Hono. Membuat refresh cookie (SameSite=Strict)
  // bekerja same-origin saat FE :3001 dan API :3000 beda port.
  server: {
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
  plugins: [
    devtools(),
    // @ts-expect-error nitro-nightly types omit rollupConfig (valid at runtime)
    nitro({ rollupConfig: { external: [/^@sentry\//] } }),
    tailwindcss(),
    tanstackStart({
      router: {
        routesDirectory: 'app',
      },
    }),
    viteReact(),
  ],
})

export default config
