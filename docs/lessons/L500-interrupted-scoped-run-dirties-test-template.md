# L500 — A scoped API test run left rows in the test template

Date: 2026-12-07 · Area: backend · Source: verify · Status: active
Keywords: template, scoped, parallel, leftover, benchmark, contiguous, truncate

## Symptom

`bun run --cwd apps/api test` on PR #753 failed two cases of `src/test/scripts/benchmark-imports.test.ts`. The error was
"stock_movements is not a contiguous fixture (4 rows, max id 487); reset it first". The QC fix commits did not touch that test.

## Cause

A scoped run (`bun run test <file>`) uses the `_test` template database directly; only the full run uses clones.
Scoped runs leave rows there, also when they end normally. A finished scoped run of `src/test/qc/sampling-standard`
on #784 left 2 stock movements and account, role, position, division, and forecast setting rows. Every clone of the
next full run copies those rows. The first guess, that only an interrupted run leaves rows, was wrong.

## Rule

Before a full API run in a worktree, count the template rows and truncate the tables that scoped runs left.

## Guard

None yet. Check with a row count of every public table of the template (only the rows of the migrations stay).
Follow-up for `ARC`: let `scripts/test-parallel.ts` refuse a template with rows outside the migration seed.

## Evidence

`/tmp/review-qc-sampling/v-api-test.log` (12287 pass, 2 fail). After `TRUNCATE ... RESTART IDENTITY CASCADE` of the seven
tables on `flamboyan_qcs_review_test`, the rerun `/tmp/review-qc-sampling/v-api-test2.log` gave 12291 pass, 0 fail.
On 2026-12-07 the hotfix template `flamboyan_qcs_main_test` held the same kind of rows after a finished scoped run.
