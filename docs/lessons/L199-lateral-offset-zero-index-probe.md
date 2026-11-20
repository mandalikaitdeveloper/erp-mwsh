# L199 — Fence a LATERAL index probe with OFFSET 0

Date: 2026-11-20 · Area: database · Source: execution · Status: active
Keywords: lateral, offset, planner, seq scan, pull-up, matched_suppliers, hash join, purchase_orders

## Symptom

The PO list supplier-name match moved into SQL with `supplier_id IN (SELECT ...)`, then with a `LATERAL` probe. Two planner tests failed: a Seq Scan of `purchase_orders` (20,000 rows) appeared.

## Cause

The planner pulls a `LATERAL` subquery without `LIMIT` or `OFFSET` up into a plain join. It then costs a hash join from the default row estimate and ignores the index probe.

## Rule

Add OFFSET 0 to a LATERAL subquery that must probe an index. Otherwise the planner makes it a join.

## Guard

The T9 test in `purchase-index-plans.test.ts` asserts no Seq Scan of `purchase_orders` and the `purchase_orders_supplier_id_po_date_idx` plan. Follow-up: add the rule to `backend-database/references/queries.md`. A skill edit needs its own `docs` branch and another model family as reviewer.

## Evidence

`docs/reviews/2026-11-20-purchase-po-supplier-search-sql-code-branch-r1.md` (variant table); `purchase-index-plans.test.ts` T9; fix commit 51de14c13.
