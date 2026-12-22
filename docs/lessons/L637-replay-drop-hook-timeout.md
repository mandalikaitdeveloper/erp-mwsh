# L637 — Give a database drop hook the timeout of its create hook

Date: 2026-12-22 · Area: backend · Source: verify · Status: active
Keywords: afterAll, timeout, drop-database, replay, test-migration, hook

## Symptom

`bun run --cwd apps/api test:migration` failed 3 tests twice: `(fail) (unnamed) [5002ms]`, "a beforeEach/afterEach hook timed out". The files were the three QC replay tests. Each file passed alone.

## Cause

The `afterAll` hook runs `DROP DATABASE ... WITH (FORCE)` on the replay database with the 5 s Bun default. The `beforeAll` hook that creates it has 120 s. Right after the parallel API suite, Postgres needed more than 5 s for the drop.

## Rule

Give an afterAll hook that drops a database the same timeout as the beforeAll hook that creates it.

## Guard

The three replay files now pass `120_000` to `afterAll`. No machine check.

## Evidence

Logs `/tmp/qc-back-merge-1027/verify/api-migration.log` and ledger row T7 of `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md`.
