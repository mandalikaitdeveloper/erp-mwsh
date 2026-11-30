# L365 — Do not probe a table with EXISTS when the query already joins it

Date: 2026-11-30 · Area: backend · Source: verify · Status: active
Keywords: EXISTS, semi join, JOIN, COUNT, report, stale statistics, dead tuples, planner, parallel suite, flaky

## Symptom

The final verify of production recipe ran the full parallel API suite. The AB7 report test (50,000 emitted rows) answered 500 after 47–54 s. The same file alone passed in 287 ms. A first fix (`ac4f06c70`) changed the line reads and the transaction bounds, and the test still failed.

## Cause

`countEmittedRows` inner-joined `production_recipe_lines` and also kept `EXISTS (SELECT 1 FROM production_recipe_lines ...)` from the shared report conditions. The planner ran the EXISTS once per joined line row. The worker clone had stale statistics and the dead tuples of the previous test. The plan became nested-loop sequential scans: O(lines × table size). The first fix guessed the slow statement; `pg_stat_activity` during the failing run named the real one.

## Rule

Do not add an EXISTS on a table that the same query already joins for the same key.

## Guard

The test "AB7 ... stale statistics" in `apps/api/src/test/production/recipe/recipe.report.test.ts` forces the nested-loop plan with dead tuples and a 2 s statement timeout. Its search variant (commit `9ec1f7529`) passes before and after the fix. The planner runs that EXISTS inside an OR as a hashed SubPlan. A candidate owner line is a query rule in `.agents/skills/backend-database/SKILL.md`. It is a follow-up for a fold branch.

## Evidence

A scratch reproduction in psql (`/tmp/item-recipe/ab7/repro-dead.sql`, not in the repo) measured the count: with the EXISTS 26,600 ms, without it 11 ms. Fix in commit `454c907ae`. Before a performance fix of a slow test, read `pg_stat_activity` during the failing run to find the slow statement.
