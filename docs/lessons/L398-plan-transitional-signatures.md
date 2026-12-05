# L398 — Transitional forms across tasks

Date: 2026-12-05 · Area: process · Source: review · Status: active
Keywords: transitional, signature, callers, typecheck, plan, task order

## Symptom

PLAN review r1 found three high findings: T7, T8, and T10 changed `warehouseSafetyStock`, `resolveFgSafetyAddition`, and `loadForecastOutletSafetyStock`, but their callers moved in later tasks, so each task's typecheck would fail.

## Cause

The plan split one signature change across tasks without saying how the intermediate commits compile.

## Rule

When tasks split a signature change and its callers, plan transitional forms and one removal task.

## Guard

Plan notes N2, N3, N5 name the transitional forms and the removal task with a grep check (`docs/plans/2026-12-05-forecast-percentage-settings.md`). Move this rule into `feature-plan` Task rules at the next fold. Guard: none yet.

## Evidence

`docs/reviews/2026-12-05-forecast-percentage-settings-plan-r1.md` (A1–A3) and r2 (A1, A2).
