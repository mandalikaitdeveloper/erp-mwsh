# L635 — Prove no legacy write through the legacy-rows fixture

Date: 2026-12-22 · Area: backend · Source: verify · Status: active
Keywords: frozen, legacy, stock_movements, arch, AC24, fixture, BR2

## Symptom

The full API suite failed one test: `frozen-legacy-tables.arch.test.ts` AC24. Four QC test files named `stock_movements` or `prisma.stockMovement`.

## Cause

The back-merge added BR2 checks that count legacy stock movements. The arch scanner reads test files too, and only `fixtures/legacy-rows.ts` may name a frozen table. The scoped test runs and the typecheck did not run the arch test.

## Rule

To prove no legacy stock write, read the frozen table through fixtures/legacy-rows.ts; run check:arch on new tests.

## Guard

`frozen-legacy-tables.arch.test.ts` AC24 in the full suite and in `check:arch`. The fixture now exports `legacyStockMovement` and `LEGACY_STOCK_MOVEMENTS_TABLE`.

## Evidence

The T9 commit and the ledger row T9 of `docs/plans/2026-12-22-back-merge-qc-incoming-special-test.md`.
