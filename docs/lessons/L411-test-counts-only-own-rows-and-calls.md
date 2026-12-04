# L411 — A test counts only the rows and calls it owns

Date: 2026-12-02 · Area: backend · Source: execution · Status: active
Keywords: parallel, worker, ADR 0011, leftover, live items, spyOn, mockClear, count, CI, AC87

## Symptom

The CI job `backend-integration` of PR #687 failed three tests that pass locally. Two AC87 template tests expected exactly 10,000 live FG items and got 400 `IMPORT_TEMPLATE_TOO_LARGE`. The S7b replay-race test expected one `putObject` call and counted 56.

## Cause

The parallel suite gives each worker one database and runs many files in it (ADR 0011). The AC87 tests assumed that no other live FG item stands in that database. The replay-race test made a `spyOn` on a module that another file had already spied. That spy kept the calls of the other file. CI runs the files in another order than the local run, so only CI saw both faults.

## Rule

Count only your own rows and calls: subtract foreign rows, and clear a spy after you create it.

## Guard

`fillLiveFgItems` in `apps/api/src/test/warehouse/item-stock/import/import.fixture.ts` subtracts the live FG items of other files. `reject.replay-race.test.ts` clears the S3 spies before the action. A temporary leaked FG item turned the old AC87 seeding red and the new one green. none yet for other tests: the follow-up is one line in `.agents/skills/backend-testing/SKILL.md`.

## Evidence

CI run 46900201458, job `backend-integration`: `import.routes.test.ts:146`, `import.template.test.ts` (AC87), `reject.replay-race.test.ts:142`. Related: L410 (SQL text order).
