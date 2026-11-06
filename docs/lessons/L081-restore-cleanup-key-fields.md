# L081 — Restore fixture fields cleanup uses

Date: 2026-11-05 · Area: backend · Source: execution · Status: active
Keywords: cleanup, prefix, fixture, barcode, afterEach, P2003, cascade, bun test

## Symptom

`bun run --cwd apps/api test src/test/integration/purchase-order.service.test.ts` failed the rm.code test and every later test. The `afterEach` cleanup threw `DriverAdapterError: ForeignKeyConstraintViolation` (P2003).

## Cause

The test set an RM `barcode` to null. `cleanupReceiptFixtures` finds fixture RMs by their barcode prefix, so it kept that RM. Its supplier then failed to delete, and each later cleanup threw again.

## Rule

In a test, restore every fixture field that a prefix cleanup uses to find its rows, in finally.

## Guard

Local: the rm.code test in `apps/api/src/test/integration/purchase-order.service.test.ts` restores the barcode in `finally`. Skill line: none yet; fold it into `backend-testing` → Style.

## Evidence

Plan `docs/plans/2026-11-05-integration-purchase-order.md`, ledger row T3; test "rm.code falls back to the RM barcode when the snapshot is null, and is null when both are null".
