# L579 — Simulate an older saved request with an audit fixture

Date: 2026-12-19 · Area: backend · Source: review · Status: active
Keywords: replay, idempotency, spyOn, T04, AB26, audit, fixture, older-request

## Symptom

The AB26 tests of the BA number change spied on `assertDecisionPhotoRules` to save a request that the new rules refuse. CODE review be r1 (F3, medium) cited T04: `spyOn` is for external IO only. The spy replaced the business rule under test.

## Cause

The test needed a request that an older server version had saved. The quickest seam switched the rule off instead of building the stored state.

## Rule

Build an older saved request from a moved audit event, never from a spy on the new rule.

## Guard

`incoming.decision-defects.test.ts` builds the stored rows of the older request (`addOlderPhoto`, `seedOlderHold`). Then it moves or copies an audit event with its key, hash, and first answer (`storeAsOlder`, `addOlderEvent`; CODE be r2 F11). The lock-wait case does it inside `holdLock`. A break-run with the rule before the lock fails it. No skill line yet; `backend-testing` → integrity is a fold candidate.

## Evidence

`/tmp/qc-ba-number-photos/reply-code-be-r1.md` (recorded in `docs/reviews/2026-12-19-qc-ba-number-photos-code-be-r1.md`), finding F3; tests "AB26: ..." of `incoming.decision-defects.test.ts`.
