# L420 — Grep tests by the callers of a changed helper

Date: 2026-12-04 · Area: process · Source: verify · Status: active
Keywords: plan, ownership, test, grep, caller, projection

## Symptom

The full API run after the be track failed in `recipe-bom.paired-gross.test.ts:96`. The test asserted the old M2 value of `loadBomProjection`. No plan task owned the file, so a fix dispatch was needed after integration.

## Cause

The plan grep searched tests for the field and label names (`safety_addition`, `SS TOKO`). The paired gross test asserts the projection numbers through `loadBomProjection` and names none of those fields.

## Rule

Before a plan changes a computed value, grep tests by each caller of the changed helper, not only field names.

## Guard

None yet. The full suite of `backend-verify` caught it before review. Candidate skill line for `feature-plan` → Ownership rules, next fold.

## Evidence

`91cc630fc`; `docs/plans/2026-12-04-forecast-safety-all-months.md` ledger row `fix be`.
