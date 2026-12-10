# L521 — A new choice field makes its guard key required

Date: 2026-12-10 · Area: backend · Source: review · Status: active
Keywords: optional, sampling_plan_key, guard key, optimistic check, H06, old client, new field, contract, superRefine

## Symptom

CODE branch review r1 (slice s01) found that a decision item with `sampling_standard_slug` and no `sampling_plan_key` passed validation. The service then skipped the check that the plan had not changed (BR14).

## Cause

`sampling_plan_key` is optional so that a retry of an old client still replays (H06). The new field `sampling_standard_slug` inherited that optional key, although no old client can send the new field.

## Rule

When a new request field depends on an optimistic guard key, require the key together with the new field.

## Guard

`validateQCIncomingRequest` in `packages/shared/src/qc/incoming/incoming.schema.ts` adds the issue on `sampling_plan_key`. Tests: the shared schema test "CODE branch r1 s01-F1" and the API case "a version and a reason without sampling_plan_key".

## Evidence

`docs/reviews/2026-12-10-qc-sampling-standard-simplify-code-branch-r1.md`, slice s01, finding F1; fix commit a5c2dd2b4.
