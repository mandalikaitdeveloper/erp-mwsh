# L202 — Clear a spy before you count its calls

Date: 2026-11-20 · Area: backend · Source: verify · Status: active
Keywords: spyOn, mockClear, logger, warn, serial, flaky, isolation

## Symptom

The O7 baseline (`bun run --cwd apps/api test`, 6486 pass) failed one new test: `permission.route.test.ts:119` expected 1 `logger.warn` call and got 195. The file passed alone.

## Cause

`apps/api/src/test/middleware/request.logger.test.ts:14` keeps a module-level `spyOn(logger, "warn")` that is never restored. In the single-process serial run, a later `spyOn` on the same method returns that spy with its earlier calls.

## Rule

Call mockClear right after spyOn before you count calls; another test file may keep that spy alive.

## Guard

`permission.route.test.ts` calls `warn.mockClear()` after each `spyOn`. Follow-up: add this rule to `backend-testing` in the next lessons fold.

## Evidence

Fix 7613f08f5 (RED: `request.logger.test.ts` + `permission.route.test.ts` in one process, exit 1; GREEN: 14 pass); plan ledger row "verify O7 baseline backend".
