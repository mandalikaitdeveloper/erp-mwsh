# L288 — Frozen clock ties JS-filled timestamps

Date: 2026-11-25 · Area: testing · Source: verify · Status: active
Keywords: setSystemTime, frozen, created_at, orderBy, flaky

## Symptom

The O7 baseline of `po-number-edit` gave 7958 pass, 1 fail: `po.flag-off-publish.test.ts:241` expected `["SUBMITTED","APPROVED"]` and received `["APPROVED","SUBMITTED"]`. The track run had passed the same file.

## Cause

The CODE be r2 fix froze the JS clock with `setSystemTime(FIXED_NOW)`. `PurchaseOrderChange.created_at` is `@default(now())`, which Prisma 7 fills on the JS side. Rows written in one call shared one `created_at`, so `orderBy: { created_at }` returned tied rows in any order. The r3 reviewer flagged the class (F6) at a raw SQL `NOW()` write, which the Postgres clock fills, so that instance was wrong and the real one was missed.

## Rule

When a test freezes the clock, order rows by a value that encodes the order, not by a JS-filled timestamp.

## Guard

None yet in a skill. Candidate line for `backend-testing` next to the fixed-clock guidance at the next fold.

## Evidence

Fix commit `e2999f2b3` (`changeTypes()` orders by `after.version`); log `/tmp/po-number-edit/o7/api-test2.log` 7959 pass, 0 fail; review record `docs/reviews/2026-11-25-po-number-edit-code-be-r3.md` F6.
