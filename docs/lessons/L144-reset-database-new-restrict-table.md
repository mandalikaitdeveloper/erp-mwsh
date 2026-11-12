# L144 — Add a new RESTRICT child table to resetDatabase

Date: 2026-11-12 · Area: backend · Source: verify · Status: active
Keywords: resetDatabase, setup, restrict, 23001, deleteMany, test

## Symptom

`resetDatabase()` failed with `23001` on `purchase_orders`: one leftover row in `purchase_order_payment_term_documents` (from 2026-10-26) blocked the delete, and later suites saw old rows.

## Cause

Migration `109b2c61` added `purchase_order_payment_term_documents` with a RESTRICT FK to `purchase_orders`, but `apps/api/src/test/setup.ts:48-51` never deletes it. An interrupted term-document run leaves a row that no reset can remove.

## Rule

When a migration adds a table with a RESTRICT FK, add its deleteMany to src/test/setup.ts before the parent.

## Guard

none yet. Follow-up: add `purchaseOrderPaymentTermDocument.deleteMany()` before `purchaseOrder.deleteMany()` in `src/test/setup.ts` on its own `bugfix/` branch. The leftover row was deleted from `flamboyan_test` by hand.

## Evidence

`/tmp/issuance-period-closed-month/be-red-1.txt`; plan ledger row T2 of `docs/plans/2026-11-12-issuance-period-closed-month.md`.
