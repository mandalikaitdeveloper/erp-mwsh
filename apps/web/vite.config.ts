/// <reference types="vitest/config" />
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
    // React is CJS (`module.exports = ...`); vitest's own SSR module runner
    // needs it inlined to apply the CJS→ESM transform. Scoped to `test` only —
    // putting this on top-level `ssr.noExternal` also forces `vite dev`'s real
    // SSR through the same path, where the raw CJS crashes with
    // "module is not defined" (Node's native require, used for external deps,
    // understands CJS directly; Vite's transform pipeline doesn't).
    server: { deps: { inline: ['react', 'react-dom'] } },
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
