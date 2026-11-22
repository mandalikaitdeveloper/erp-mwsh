# L211 — Relax old CHECKs for a new row kind

Date: 2026-11-22 · Area: database · Source: execution · Status: active
Keywords: CHECK, pg_constraint, source_kind, prqc_source_check, migration, new row kind

## Symptom

The T6 REJECT_REPLACE tests failed on the real schema: 9 fail with SQLSTATE 23514 from `prqc_source_check` (`num_nonnulls(count_id, incoming_correction_id) = 1`). A REJECT_REPLACE correction carries neither reference.

## Cause

The design and the contract migration added `source_kind` values to `purchase_receipt_quantity_corrections` but read only `schema.prisma`, where CHECK constraints do not appear. The CHECK lives only in migration `20261019090000_qc_incoming`.

## Rule

Before a migration adds a row kind, list the table's CHECK constraints and relax each one that refuses it.

## Guard

Migration test `purchase-receipt-flow.test.ts` (REJECT_REPLACE accepted without references, refused with `count_id`). Owner skill line: none yet (next lessons fold into `backend-database` and `feature-design` data.md checks).

## Evidence

Fix `4be5b258c` (migration `20261122020000_prqc_reject_replace_source`); ledger rows T6 in `docs/plans/2026-11-21-purchase-receipt-flow.md`.
