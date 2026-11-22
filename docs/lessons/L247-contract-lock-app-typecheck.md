# L247 — Run both app type checks in the contract lock Verification

Date: 2026-11-22 · Area: process · Source: review · Status: active
Keywords: contract-lock, typecheck, turbo, template, plan, flow-6.2

## Symptom

The PLAN review r1 found F3 (medium). The contract lock task T4 ran the shared gate and parity
but not `bunx turbo run typecheck --filter=@erp/api --filter=@erp/web`.

## Cause

The plan copied the T4 Verification from `feature-plan/templates/plan.md`. The template line
lacked the type check that flow §6.2 step 4 requires.

## Rule

Put the turbo typecheck of @erp/api and @erp/web in every contract lock Verification.

## Guard

`feature-plan/templates/plan.md` T4 Verification now names the turbo type check.

## Evidence

Review file `docs/reviews/2026-11-22-stock-opname-plan-r1.md`. Branch `feature/stock-opname-gudang`.
