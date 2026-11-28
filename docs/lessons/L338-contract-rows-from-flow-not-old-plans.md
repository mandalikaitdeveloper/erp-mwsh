# L338 — Contract rows follow flow 6.2

Date: 2026-11-28 · Area: process · Source: review · Status: active
Keywords: contract lock, apps/api/src, setup.ts, migration test, plan, ownership, flow 6.2

## Symptom

PLAN review r1 F1 flagged task T3, the contract lock. Its files held `apps/api/src/test/setup.ts` and a migration test under `apps/api/src/`.

## Cause

The plan copied its contract row from the slice 1 plan. That plan had the same rows. `docs/ai-development-flow.md:324` says the lock writes nothing under `apps/api/src/`.

## Rule

Check each contract-lock path against flow §6.2; never copy contract rows from an earlier plan.

## Guard

none yet: the PLAN review caught it; the plan template does not repeat the rule in its contract row.

## Evidence

`docs/reviews/2026-11-27-item-issuance-plan-r1.md` F1; fix commit 4e05cfcbb (new be task T26).
