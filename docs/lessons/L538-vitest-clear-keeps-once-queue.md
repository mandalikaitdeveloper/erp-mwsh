# L538 — Reset mocks of a new group in beforeEach

Date: 2026-12-09 · Area: frontend · Source: review · Status: active
Keywords: vitest, clearAllMocks, mockReset, mockResolvedValueOnce, once, beforeEach, leak, order

## Symptom

In the FE-fix-r1 tests of the decision dialog, a case that stopped early left its `mockResolvedValueOnce` answers queued. The next case could receive those answers instead of its own.

## Cause

`vi.clearAllMocks` clears the call history only. It keeps the queued once-implementations, so the queue of one case leaks into the next.

## Rule

In each Vitest group beforeEach, call mockReset on shared mocks; clearAllMocks keeps the Once queues.

## Guard

`resetChoiceMocks` in `apps/web/src/test/qc/incoming/incoming-decision-dialog.test.tsx:717-719` resets the shared mocks per case. No lint checks other files. Follow-up: add the rule to `.agents/skills/frontend-testing/SKILL.md`.

## Evidence

Commit `dde53b51c` (fix of CODE fe r1) added `resetChoiceMocks` and its comment "clearAllMocks keeps the once-queues".
