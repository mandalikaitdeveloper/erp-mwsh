# L618 — A changed shared test fixture breaks tests outside the task folders

Date: 2026-12-22 · Area: backend · Source: review · Status: active
Keywords: fixture, createPlanRow, importer, verification, scope, stock_domain

## Symptom

The final `backend-verify` on `92763e461` gave 12668 pass, 1 fail: `item-stock-ledger.test.ts` expected a LEGACY opname to be refused, and the promise resolved. QA recorded it as finding Q1 (medium).

## Cause

S12f task T10 changed `createPlanRow` in `src/test/warehouse/stock-opname/fixtures.ts` to build ITEM headers. Its Verification ran only the warehouse and integration folders. Three other tests import the same fixture and still need a LEGACY header: `src/test/lib/item-stock-ledger.test.ts`, `stock.adjust.test.ts`, and `import.freeze.test.ts`.

## Rule

When a task changes what a shared test fixture builds, grep its importers and run each file.

## Guard

None yet. Candidate line for `feature-plan` → Verification: a task that changes a shared fixture lists `rg -l "<fixture name>" apps/api/src/test` and runs every file it prints.

## Evidence

Fix `d4f450026` (`createLegacyPlanRow`); QA report `docs/qa/2026-12-22-item-s12f.md` finding Q1; plan `docs/plans/2026-12-21-item-s12f-full-history.md` ledger row `verify O7`.
