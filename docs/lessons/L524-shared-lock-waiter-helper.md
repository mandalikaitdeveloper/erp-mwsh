# L524 — Import the shared lock-waiter helper; a local copy counted other databases

Date: 2026-12-09 · Area: backend · Source: verify · Status: active
Keywords: pg_stat_activity, current_database, datname, lockWaiters, waitForLockWaiters, race, parallel, flaky, ADR-0011

## Symptom

The item S3b-1 QA baseline `bun run --cwd apps/api test` failed one case of
`src/test/warehouse/stock/condition/attachment.upload.test.ts` ("the 31st file …", L381): `putSpy` had 0 calls.
The same file passed 4 of 4 runs alone. Only the parallel suite failed it.

## Cause

`condition.fixture.ts` (`waitUntilLockWaits`, `waitUntilLockWaiters`) had a local copy of the lock-waiter count
without `datname = current_database()`. `pg_stat_activity` is cluster-wide, and each parallel worker has its own
database on the same cluster (ADR 0011). A lock waiter of another worker satisfied the count, so the holder released
too early. The upload pre-check then read 30 rows and refused before S3. The skill reference
`backend-testing/references/integrity.md` told agents to copy the helpers, although `src/test/fixtures/race.ts`
already shares them with the filter.

## Rule

Import waitForLockWaiters from src/test/fixtures/race.ts; never count pg_stat_activity without datname = current_database().

## Guard

`.agents/skills/backend-testing/references/integrity.md` → "Deterministic races" now says to import the helpers from
`src/test/fixtures/race.ts` and not to copy them. A repo-wide check of `FROM pg_stat_activity` in `apps/api/src/test`
found no other query without a database or pid filter (2026-12-09). No machine check yet.

## Evidence

Baseline log `/tmp/item-s3b-rm-recommendation/baseline/api-test.log` (1 fail of 12132). Probe with a foreign advisory
lock waiter in another database: RED 11 pass 1 fail, GREEN 12 pass. Fix `d5d64346c`. The fixture, the test, and the
attachment service are unchanged on this branch against `origin/staging`. So the defect is on the PR base (L523).
