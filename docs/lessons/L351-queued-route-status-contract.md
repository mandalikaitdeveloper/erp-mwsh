# L351 — A queued route answers 202; its failure shows in the job status

Date: 2026-11-30 · Area: backend · Source: review · Status: active
Keywords: BullMQ, queue, 202, job status, acceptance criteria, run, targeted run, HTTP status

## Symptom

DESIGN r2 F17: AC35 expected HTTP 400 for a targeted RM run with no usage, but the run route enqueues a BullMQ job and answers 202.

## Cause

The service error happens in the worker; the status endpoint returns `state: failed` with a generic error, never the service status code.

## Rule

For a queued action, an AC names 202 and the job status, never the service HTTP status.

## Guard

AC35 now asserts 202, then `GET /forecast/rm/run/:jobId` answers 200 with `state: failed` (`rm-forecast.routes.test.ts`).

## Evidence

`docs/reviews/2026-11-30-issuance-mode-design-r2.md` F17, `-design-r3.md` F28.
