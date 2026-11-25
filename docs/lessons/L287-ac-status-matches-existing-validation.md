# L287 — AC status code matches the existing validation

Date: 2026-11-25 · Area: api · Source: review · Status: active
Keywords: 400, 422, validate, reason

## Symptom

CODE be r1 of `po-number-edit` (F1, medium, H01) found `RequestPurchaseOrderAmendBodySchema` in the backend feature schema. It relaxed the shared `reason` rule so that the service could answer 422 for a blank reason.

## Cause

AC25 in the module README said 422 for an empty reason. The existing amend route already answers 400 with the field path `reason` through `validate("json", RequestPurchaseOrderAmendSchema, 400)`. The builder followed the AC and broke the wire-schema rule to reach it.

## Rule

Before an AC names a status code for an existing field, read the route `validate(...)` status for it.

## Guard

None yet in a skill. Candidate line for `feature-discovery` AC rows at the next fold. On this branch AC25 changed to 400.

## Evidence

Review record `docs/reviews/2026-11-25-po-number-edit-code-be-r1.md` F1; README AC25; plan ledger row `review CODE be r1`.
