# L212 — Contract lock stays additive

Date: 2026-11-22 · Area: process · Source: execution · Status: active
Keywords: contract lock, nullable, prisma types, typecheck, N6, apps/api/src, required response field, optional

## Symptom

Contract phase A made `qc_incomings` and `qc_lots` destinations nullable; `tsc --noEmit` on apps/api then reported 38 errors in `apps/api/src/modules/application/qc/`, and later 2 TS18047 in API tests from the nullable shared response field. On 2026-11-23 a plan added a required `fg_status` to `ResponseFGRecipeSchema` in the lock. The PLAN reviewer found that `mapRecipeResponse` breaks. The lock may not fix it.

## Cause

The plan put a NOT NULL to nullable change into the contract lock, which writes nothing under `apps/api/src/` (flow §6.2). Prisma types change with the column, so every reader breaks at the lock. A new required response field breaks every typed mapper in the same way.

## Rule

Keep the contract lock additive for apps/api: no nullable column change, no new required response field.

## Guard

Plan note N6 of `docs/plans/2026-11-21-purchase-receipt-flow.md` (the nullable step moved to the first be task, with the readers). Plan note N2 of `docs/plans/2026-11-23-recipe-discontinue.md` (optional response field, the be task fills it). Owner line: `feature-plan` task rule 2 (L212).

## Evidence

Plan commits `b06361df7`, `62f6965c2`; contract SHA `46bb8a832`; be migration `71d91f6b8`. Review `docs/reviews/2026-11-23-recipe-discontinue-plan-r2.md` F1.
