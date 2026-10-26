# L042 — Start Prisma promises before waiting

Date: 2026-10-26 · Area: backend · Source: execution · Status: active
Keywords: PrismaPromise, lazy, executeRaw, race, lockWaiters, timed out

## Symptom

The T3 held-lock test failed with "race setup timed out" and a 5000 ms hook timeout. `waitUntil(lockWaiters() >= 1)` never saw the competing `UPDATE`.

## Cause

`prisma.$executeRaw` returns a lazy PrismaPromise. It sends the query only when `.then()` or `await` runs, so the stored promise never reached the database. Interactive `$transaction` calls start at once, which hid the difference.

## Rule

In a race test, start a Prisma query with .then() before you wait for its lock.

## Guard

`apps/api/src/test/lib/integration-stock-location.test.ts` → "holds the outlet share lock until the caller commits" starts the query with `.then(() => undefined)` and a comment. A line in `backend-testing/references/integrity.md` (Pattern B) follows at the next fold.

## Evidence

Plan 2 T3 ledger row; commit `5a82ce61` (test fixed before the commit).
