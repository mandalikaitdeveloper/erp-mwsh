# L238 — New stock location month row

Date: 2026-11-21 · Area: database · Source: review · Status: active
Keywords: period_month, exact-month, stock, location, carry, in-transit, forecast

## Symptom

DESIGN review r1 F3 of the warehouse transfer. The ADR said the period rules of the ledger cover the
in-transit Warehouse with no new code. The stock in transit would read 0 from the first day of a new month.

## Cause

Wrong assumption: the ledger carries a balance over the months. It opens a month only at a posting.
Every stock read uses the rows of its exact month. Other Warehouses get their month row from the stock import.

## Rule

Before a design adds a stock location, name what writes its balance row in each new month.

## Guard

None yet. Follow-up after the start bundle: add the rule to `backend-database` and to `feature-design` step 1.

## Evidence

`docs/reviews/2026-11-21-warehouse-transfer-design-r1.md` F3. The fix is BR27 and the month carry job in
`docs/modules/warehouse/transfer/flow.md`.
