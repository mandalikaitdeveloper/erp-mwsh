/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import { devtools } from '@tanstack/devtools-vite'

import { tanstackStart } from '@tanstack/react-start/plugin/vite'

import viteReact from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { nitro } from 'nitro/vite'

const config = defineConfig({
  // Pastikan React diproses Vite CJS→ESM transform, jangan dieksternalisasi.
  // TanStack Start optimizeDeps.include untuk react cuma terapkan di env SSR/client,
  // bukan di environment test Vitest.
  ssr: { noExternal: ['react', 'react-dom'] },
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
    nitro({ rollupConfig: { external: [/^@sentry\//] } }),
    tailwindcss(),
    tanstackStart({
      router: {
        routesDirectory: 'app',
      },
    }),
    viteReact(),
  ],
  test: {
    // archunit's vitest adapter extends the global `expect` with custom
    // matchers (toPassAsync) on import — it throws without this, even though
    // every other test in this repo explicitly imports `expect` from vitest.
    globals: true,
    // archunit's dependOnFiles() scans every matching file under src/features/**
    // per call; FL1 does two scans in one test. Cost scales with total file
    // count in the monorepo, not with any single test's complexity — vitest's
    // 5000ms default started tripping on cold-cache CI runners (BE's equivalent
    // check:arch already uses --timeout 60000 for the same reason).
    testTimeout: 30_000,
  },
})

export default config
