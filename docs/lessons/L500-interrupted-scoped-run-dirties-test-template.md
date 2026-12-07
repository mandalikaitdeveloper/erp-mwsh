# L500 — An interrupted scoped API test run left rows in the test template

Date: 2026-12-07 · Area: backend · Source: verify · Status: active
Keywords: template, scoped, parallel, leftover, benchmark, contiguous, truncate

## Symptom

`bun run --cwd apps/api test` on PR #753 failed two cases of `src/test/scripts/benchmark-imports.test.ts`. The error was
"stock_movements is not a contiguous fixture (4 rows, max id 487); reset it first". The QC fix commits did not touch that test.

## Cause

A scoped run (`bun run test <file>`) uses the `_test` template database directly; only the full run uses clones.
Earlier scoped runs in this worktree stopped before their `afterAll` cleanup. They left purchase receipt movements and
accounts, roles, positions, divisions, outlets, and a forecast setting in the template. Every clone of the next full run
copied those rows. A rerun of the four changed QC test files alone left no rows.

## Rule

Before a full API run in a worktree, count the template rows and truncate the tables that scoped runs left.

## Guard

None yet. Check with a row count of every public table of the template (only the rows of the migrations stay).
Follow-up for `ARC`: let `scripts/test-parallel.ts` refuse a template with rows outside the migration seed.

## Evidence

`/tmp/review-qc-sampling/v-api-test.log` (12287 pass, 2 fail). After `TRUNCATE ... RESTART IDENTITY CASCADE` of the seven
tables on `flamboyan_qcs_review_test`, the rerun `/tmp/review-qc-sampling/v-api-test2.log` gave 12291 pass, 0 fail.
