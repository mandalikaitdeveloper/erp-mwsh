# L279 — A singleton settings row outlives resetDatabase

Date: 2026-11-24 · Area: backend · Source: verify · Status: active
Keywords: resetDatabase, singleton, forecast_settings, parallel, flaky, setup

## Symptom

`bun run --cwd apps/api test` (4 parallel workers) failed `rm-planning.source.test.ts:119` with `Expected: 18, Received: 14` in some full runs. Serial runs passed.

## Cause

`resetDatabase()` never reset the singleton `forecast_settings` row, and 27 test files write it. A leftover `fg_forecast_active = false` from an earlier file on the same worker switched the BOM safety source to AVG_SALES. Serial passed only because the file order reset it by chance.

## Rule

Reset a singleton row whose required fields all have schema defaults in resetDatabase: delete, then create it empty.

## Guard

`src/test/setup.reset.test.ts` case "puts the singleton forecast settings back to the schema defaults"; the `backend-testing` SKILL.md line on singleton rows. The rule covers only rows whose required fields all have schema defaults. `purchase_order_approval_policies` (`po_approval_enabled`) and `recommendation_release_settings` (`released_at`) have a required field without a default, so `create({ data: {} })` would fail; they stay out of `resetDatabase()`. The approval policy tests delete and create their row in `beforeEach`; `sign-off.workflow.test.ts:329-333` restores the `released_at` it changes.

## Evidence

Fix `911f8aa3e`; repro `/tmp/forecast-group-load/h1-false.log` and `h1-true.log`; plan `docs/plans/2026-11-24-forecast-group-load-timeout.md`; review `docs/reviews/2026-11-24-forecast-group-load-timeout-code-branch-r1.md` (APPROVED).
