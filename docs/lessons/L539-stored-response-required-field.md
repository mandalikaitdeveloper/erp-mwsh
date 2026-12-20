# L539 — A required response field breaks the replay of a stored result

Date: 2026-12-16 · Area: backend · Source: review · Status: active
Keywords: replay, idempotency, stored result, response schema, required field, ZodError, S11, release, deploy

## Symptom

A retry of Terima Fisik, a decision, or a shipment save over the release of the count by boxes gave a `ZodError` (500). The first attempt was stored before the release and had no `surplus_remainder_qty`, no box fields, and no `count_result`.

## Cause

The contract made new response fields required. The replay reads the first result from the database and parses it with the current response schema (S11). No test used a stored result of the old shape.

## Rule

Before a response field becomes required, list every parser of a stored response; give old results a default.

## Guard

`incoming-stored-result.shared.ts` and `tracking-stored-result.shared.ts` fill the missing fields. Two tests replay a stored result of the old shape.

## Evidence

CODE review round 1 of `docs/plans/2026-12-16-qc-lot-quantity.md` (be2-2, be3-1, be4-1); tests `apps/api/src/test/qc/incoming/incoming.legacy-replay.test.ts` and `apps/api/src/test/purchase/tracking/tracking.routes.test.ts`.
