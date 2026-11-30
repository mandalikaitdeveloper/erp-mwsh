# L350 — A forecast row is not a run record

Date: 2026-11-30 · Area: docs · Source: review finding · Status: active
Keywords: design, previous run, rm_forecasts, model_used, reset, horizon, skip, run record, provenance

## Symptom

The model-switch-margin design read "the model of the previous run" from `rm_forecasts.model_used` of month M−1.
The DESIGN reviewer showed three gaps: a short horizon or a skipped RM leaves no M−1 row, Reset Forecast deletes
the rows of a period, and a later run of M−1 changes the row that a rerun of M reads.

## Cause

The design treated a projected value table as the history of runs. A forecast row holds a projection that later
runs, resets, and finalization change; it does not record which run chose what.

## Rule

Before a design reads "the previous run" from a result table, list what overwrites or deletes its rows.

## Guard

`feature-design` step 6 part B and the DESIGN review check every "previous" or "last" read against its writers and
deleters. The fixed design stores one decision per RM and period and freezes the previous model.

## Evidence

`docs/reviews/2026-11-30-forecast-model-switch-margin-design-r1.md` F1;
`apps/api/src/modules/application/forecast/rm/internal/rm-forecast.reset.shared.ts:125-137`.
