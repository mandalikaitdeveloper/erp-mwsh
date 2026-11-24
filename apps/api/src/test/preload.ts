import { beforeAll, afterAll } from 'bun:test';

// AC2 (BR2): the tests that prove a lock timeout use a short timeout, never the production 30 s.
// This runs before any test module imports src/config/env.ts. .env.test or the shell can override it.
if (!process.env.PO_DRAFT_LOCK_TIMEOUT_MS) process.env.PO_DRAFT_LOCK_TIMEOUT_MS = '2000';

// BR2: the same for the arrival lock wait (RW-SF3). A test that holds the lock for another request
// proves the 409 after 0.8 s instead of the production 10 s.
if (!process.env.TRACKING_ARRIVAL_LOCK_WAIT_MS) process.env.TRACKING_ARRIVAL_LOCK_WAIT_MS = '800';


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
