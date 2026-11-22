# L232 — An idempotent replay is checked before every state guard

Date: 2026-11-21 · Area: backend · Source: review · Status: active
Keywords: idempotency, replay, state guard, CANCELLED, S11, T08, attachment upload, retry

## Symptom

CODE review r1 of the whole branch of `arrival-sj-document` (F1): an upload retry with the same key, sent after the arrival was cancelled, got 409 `QC_ATTACHMENT_LOCKED`. The file of the first request was stored.

## Cause

The new status guard ran before `findUploadReplay`. A later state change then hid the first result.

## Rule

In an S11 endpoint, check the identical replay before each state guard, outside and inside the lock.

## Guard

Test in `apps/api/src/test/qc/attachment/attachment.service.test.ts` (retry after the cancel). Candidate line for `backend-endpoint` at the next fold.

## Evidence

`docs/reviews/2026-11-20-arrival-sj-document-code-branch-r1.md`; fix commit `de4511f09`.
