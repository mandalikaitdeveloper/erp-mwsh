import { defineConfig } from 'vitest/config'

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    // archunit's adapter extends the global expect with custom matchers.
    globals: true,
    // Architecture scans can exceed Vitest's default timeout on cold CI runs.
    testTimeout: 30_000,
    setupFiles: ['./src/test/setup.ts'],
  },
})
