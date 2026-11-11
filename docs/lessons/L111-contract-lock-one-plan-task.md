# L111 — Plan the contract lock as one task

Date: 2026-11-11 · Area: process · Source: review · Status: active
Keywords: feature-plan, contract lock, H07, one commit, migration, shared contract, template, T1 T2

## Symptom

PLAN review r2 found that the plan had three contract tasks with three commits. `backend-dev-flow` and H07 ask for one contract-lock commit.

## Cause

The plan followed `feature-plan/templates/plan.md`, which shows T1 (migration) and T2 (shared contract) as two tasks, and rule 1 "one task = one commit".

## Rule

Plan the contract lock as one task with one commit: migrations, enums, and shared schemas together.

## Guard

none yet (fold into `feature-plan/templates/plan.md` and `feature-plan` rule 2: one `contract` row).

## Evidence

`docs/reviews/2026-11-10-po-discount-plan-r2.md` F1; plan note N8.
