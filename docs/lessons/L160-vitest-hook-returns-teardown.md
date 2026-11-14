# L160 — Vitest hook returned a mock as teardown

Date: 2026-11-13 · Area: frontend · Source: execution · Status: active
Keywords: vitest, beforeEach, teardown, mockReset, arrow, hook, timeout, frontend-testing

## Symptom

Two tests of `rm-category-filter.test.tsx` failed: one with "Hook timed out in 10000ms" at `beforeEach`, one with the rejected "network" error of its own mock.

## Cause

`beforeEach(() => listMock.mockReset())` returns the mock, because `mockReset` returns it. Vitest runs a function returned from `beforeEach` as teardown. So it called the mock again. A pending promise hung, and a rejection surfaced.

## Rule

Write Vitest hook bodies in braces; a function returned from beforeEach runs as its teardown.

## Guard

None yet. Fold this rule into `frontend-testing` (patterns) at the next fold; the backend twin is L050 in `backend-testing`.

## Evidence

`apps/web/src/test/forecast/rm/components/rm-category-filter.test.tsx` (branch `feature/wo-bulk-approve-selection`, T16 commit).
