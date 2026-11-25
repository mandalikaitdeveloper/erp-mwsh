# L290 — Restrict FK breaks test cleanups

Date: 2026-11-25 · Area: database · Source: verify · Status: active
Keywords: restrict, cascade, foreign

## Symptom

The `be` worker of `po-number-edit` stopped before T7: at fork `0c05c6ed4`, `bun run --cwd apps/api test src/test/purchase/po` gave 618 pass, 318 fail, and forecast, qc, and integration gave 438 fail. Each failure was `purchase_order_numbers_po_id_fkey` refusing a `purchaseOrder.deleteMany()`.

## Cause

The design gave the new registry `onDelete: Restrict` to `purchase_orders` and fixed only `resetDatabase()`. It did not grep the deletes of the parent table: 50 test files and `apps/api/scripts/reset-purchase-v15.ts` delete POs directly.

## Rule

Before a design adds a Restrict FK to an existing table, grep test and script deletes of that table.

## Guard

None yet in a skill. Candidate line for `feature-design` step 1 next to L137 at the next fold. On this branch the FK became `ON DELETE CASCADE` (user decision, plan N7).

## Evidence

Fix commit `123f5790d` (`fix(purchase): registry FK on delete cascade (N7)`); plan `docs/plans/2026-11-25-po-number-edit.md` note N7 and ledger row `task N7`.
