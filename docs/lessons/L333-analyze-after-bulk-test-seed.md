# L333 — ANALYZE after a bulk test seed

Date: 2026-11-28 · Area: backend · Source: verify · Status: active
Keywords: ANALYZE, statistics, planner, seed, generate_series, 504, timeout, flaky, full suite

## Symptom

The full API suite failed once. The `issuance-report.test.ts` case S18 answered 504 after 135 seconds. A serial run at load average 13 failed the same way. The case alone answered in 330 ms.

## Cause

The test inserted 50,000 items and 50,000 issuance rows with raw SQL. Then it queried at once. The planner still used the statistics of nearly empty tables [Likely]. Under load, the first count query exceeded the 60-second request timeout.

## Rule

After a bulk raw INSERT in a test, run ANALYZE on the tables before timed queries.

## Guard

`apps/api/src/test/item/issuance/issuance-report.test.ts` S18 runs ANALYZE after the seed (commit d8ccc2775); lesson L201 covers the load check.

## Evidence

Plan ledger rows `O7 baseline` and `fix be S18` in `docs/plans/2026-11-27-item-issuance.md`; logs of the failing and passing runs.
