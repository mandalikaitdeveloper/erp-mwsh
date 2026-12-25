# L656 — Round half up in SQL in whole cents

Date: 2026-12-24 · Area: database · Source: review · Status: active
Keywords: ROUND, numeric, division, half up, cents, div, migration, rounding, PostgreSQL

## Symptom

The D9 CODE review r1 found two cases in the migration (B1-R1-F1, B3-R1-F2). An exact value just below the half cent was stored one cent too high. The extra cent closed an allocation that still held 0.01.

## Cause

`ROUND(a * n / d, 2)` divides first. The numeric division of PostgreSQL rounds its own result to a limited number of digits. A value of 20000.00499999999 becomes 20000.005000000000, and `ROUND` then rounds it up.

## Rule

Round half up in SQL in whole cents with integer arithmetic, never ROUND of a numeric division.

## Guard

The migration `20261224120000_po_allocation_cancel_unit` uses `div(200 * a * n + d, 2 * d) * 0.01`. Two migration test cases hold the counterexamples. A skill line in `backend-database` is a follow-up for a docs branch.

## Evidence

`docs/reviews/2026-12-24-po-cancel-allocation-unit-code-be-r1.md` (B1-R1-F1, B3-R1-F2). Tests: `po-allocation-cancel-unit.migration.test.ts`, cases B1-R1-F1 and B3-R1-F2.
