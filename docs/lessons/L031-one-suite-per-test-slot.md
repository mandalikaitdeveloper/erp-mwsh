# L031 — One suite per test slot

Date: 2026-10-23 · Area: backend · Source: execution · Status: active
Keywords: bun test, parallel, test database, REDIS_DB, setup, unique constraint, flaky, background

## Symptom

The full API suite ran in the background. The author started a targeted `bun test` and a mutation check against the same `flamboyan_test` database. The targeted run failed in `src/test/setup.ts` ("Unique constraint failed on the fields: (`id`)" for the test account), and the full suite reported two failures in unrelated files.

## Cause

Both runs reset and seed the same database and `REDIS_DB` index. Their setup and cleanup interleaved.

## Rule

Never start a second test run on a database and Redis pair while a suite runs there.

## Guard

`feature-execute` §2 "One controller owns each Postgres database and `REDIS_DB` pair". No script check.

## Evidence

`docs/plans/2026-10-23-recommendation-approval.md` ledger row "verify" after code review r8; `/tmp/recommendation-approval/mut2.log` and `api-full-r8.log` (local only).
