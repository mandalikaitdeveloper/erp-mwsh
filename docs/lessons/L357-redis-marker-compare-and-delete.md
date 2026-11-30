# L357 — Free a Redis marker by compare-and-delete

Date: 2026-11-30 · Area: backend · Source: review · Status: active
Keywords: SET NX, marker, enqueue, compare-and-delete, import, J03, retry, BullMQ

## Symptom

CODE review r1 of production recipe, slice 09, finding F1: the import execute sets the Redis request marker with `SET NX`, then enqueues the job. When the enqueue failed, the marker stayed. A retry answered 409 although no job existed, until the marker TTL ended.

## Cause

The author set the marker before the enqueue and wrote no cleanup for the failure path. A plain `DEL` is also wrong. After the TTL, another request can own the key, and `DEL` frees its marker.

## Rule

Free a Redis SET NX request marker by compare-and-delete when the step after it fails.

## Guard

The tests in `apps/api/src/test/production/recipe/import/import.retry.test.ts`: "the retry after a failed enqueue queues the job and answers queued" and "a marker that another request wrote is not deleted". A candidate owner line is a step of `.agents/skills/backend-jobs/SKILL.md`. It is a follow-up for a fold branch.

## Evidence

`docs/reviews/2026-11-30-production-recipe-code-be-r1.md` (slice 09, F1, accepted). Fix in commit `9422cf2cb`. Related: L184 (compare-and-delete in a session cleanup) and L142.
