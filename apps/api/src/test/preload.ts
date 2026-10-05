import { beforeAll, afterAll } from 'bun:test';

// Architecture/convention tests (src/test/arch/) are purely structural — they
// parse source files and must NOT require a database. When ARCH_ONLY=1 we skip
// the DB/Redis preload entirely and, crucially, avoid even importing ./setup.js:
// its transitive config/env import hard-fails (envalid) when DATABASE_URL is
// absent, e.g. in CI (sop-gate) where no .env is present.
const ARCH_ONLY = process.env.ARCH_ONLY === '1';
const MIGRATION_ONLY = process.argv.some((arg) => arg.includes('src/test/migration/'));

// Reject inherited development env before loading test modules or their hooks.
if (!ARCH_ONLY) {
  const { assertCurrentTestEnvironment } = await import('./test-environment.js');
  await assertCurrentTestEnvironment(MIGRATION_ONLY);
}

beforeAll(async () => {
  if (ARCH_ONLY || MIGRATION_ONLY) return;
  const { resetDatabase, flushRedis } = await import('./setup.js');
  await resetDatabase();
  await flushRedis();
});

afterAll(async () => {
  if (ARCH_ONLY || MIGRATION_ONLY) return;
  const { resetDatabase, flushRedis } = await import('./setup.js');
  await resetDatabase();
  await flushRedis();
});
