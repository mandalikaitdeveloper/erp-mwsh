# L611 — A race test passed while the loser died on a deadlock

Date: 2026-12-16 · Area: backend · Source: review · Status: active
Keywords: race, allSettled, rejected, deadlock, 40P01, lock order, attachment, foreign key, T07

## Symptom

The test of a BA delete against a decision passed, but the losing call failed with `deadlock detected`. The user would see a 500.

## Cause

The test checked only one `fulfilled` and one `rejected`. The delete locked the lot first. Its audit event then needed a key lock on the Incoming, which the decision held.

## Rule

In a race test, assert the business error code of each refused call, not only that one call was refused.

## Guard

The test reads the code of the loser: `STALE_VERSION` or `QC_ATTACHMENT_LOCKED`. The BA upload and delete now lock the Incoming before the lot.

## Evidence

`docs/reviews/2026-12-16-qc-lot-quality-release-code-be-r1.md` (be7-3); test AB17 in `incoming.decision-hold.test.ts`.
