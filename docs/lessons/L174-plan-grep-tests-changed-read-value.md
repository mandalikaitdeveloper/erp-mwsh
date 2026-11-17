# L174 — Plan misses a test outside the module that asserts a changed read value

Date: 2026-11-17 · Area: process · Source: verify · Status: active
Keywords: plan, ownership, test, outside, module, read, value, baseline

## Symptom

The O7 baseline on the merged branch failed one of 5,729 API tests. `safety-stock.service.test.ts:164` expected Toko 2 and got 0.

## Cause

The plan gave the be track only `src/test/forecast/` and `src/test/reports/`. An outlet test also read the Forecast FG Toko value that BR3 changed. L055 covers renamed labels and removed symbols, not changed values.

## Rule

Before a plan changes a read value, grep tests outside the module that assert it; give each an owner.

## Guard

None yet. Follow-up: extend the L055 line in `feature-plan/SKILL.md` to changed read values, on its own `docs/` branch with a cross-model review.

## Evidence

`docs/plans/2026-11-17-forecast-method-scope.md` ledger rows "O7 baseline" and "be fix (O7)"; fix commit `de4c83ba2`.
