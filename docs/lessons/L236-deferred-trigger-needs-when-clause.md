# L236 — A deferred constraint trigger queues an event only for rows that matter

Date: 2026-11-22 · Area: database · Source: verify · Status: active
Keywords: deferred constraint trigger, WHEN clause, pending trigger events, ALTER TABLE, 55006, migration test

## Symptom

O7 baseline of the `arrival-sj-document` rework: two tests of `purchase-receipt-flow.test.ts` (from `main`) failed with `cannot ALTER TABLE "qc_incomings" because it has pending trigger events`.

## Cause

The deferred constraint triggers of this branch had no `WHEN` clause. Every inserted arrival queued an event, also a row with `sj_document_required = false`. A later `ALTER TABLE` in the same transaction was refused.

## Rule

Give a deferred constraint trigger a WHEN clause. Rows that cannot break the invariant queue no event.

## Guard

Migration test of T38 (an `ALTER TABLE` after an insert in one transaction). Candidate line for `backend-database` at the next fold.

## Evidence

Plan ledger row `verify | O7 baseline` (2026-11-22); `apps/api/src/test/migration/purchase-receipt-flow.test.ts`.
