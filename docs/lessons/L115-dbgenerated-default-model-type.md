# L115 — dbgenerated default keeps the model required

Date: 2026-11-11 · Area: database · Source: execution · Status: active
Keywords: dbgenerated, default, prisma, model, fixture, LIKE, INCLUDING

## Symptom

After `currency SupplierCurrency @default(dbgenerated())`, T1 run 1 failed `tsc` with 14 `TS2322 Property 'currency' is missing` in `sheet.utils.test.ts`, and `test:migration` failed with `23502` in `purchase-index-plans.test.ts:218`.

## Cause

Plan note N6 assumed the default makes `currency` optional everywhere. It makes only the Prisma create input optional; the model (output) type stays required. A test table made with `LIKE … INCLUDING ALL` copies `NOT NULL` but not the trigger that fills the value.

## Rule

With @default(dbgenerated()), fix fixtures typed as the model and test tables copied with LIKE.

## Guard

none yet. Follow-up: a `backend-database` line in the next lessons fold.

## Evidence

Plan ledger row `implement-B run 1` (T1) and commit 99437884 (fixture fixes in `sheet.utils.test.ts` and `purchase-index-plans.test.ts`).
