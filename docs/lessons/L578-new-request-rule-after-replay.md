# L578 — New request rule runs after the replay lookup

Date: 2026-12-19 · Area: backend · Source: review · Status: active
Keywords: request, rule, replay, idempotency, S11, FS12, schema

## Symptom

The BA number design put the Hold photo rule and the 5-photo cap in the shared parse schema of the decision request.
DESIGN+PLAN review r1 (finding F1, high) showed that the route parses before the service reads the stored replay.
A resend of a Hold saved before the change would get 422 instead of its first answer.

## Cause

The design treated a stricter request rule as a pure validation change. It did not trace the order of parse, replay lookup, and save.

## Rule

Run a new request refusal after the replay lookup, so a resend of an older saved request still replays.

## Guard

AB26 of `docs/modules/qc/final-decision/README.md` tests the replay of an older Hold. No skill line yet; `backend-endpoint` next to L376 is a fold candidate.

## Evidence

`docs/reviews/2026-12-19-qc-ba-number-photos-design-plan-r1.md`, finding F1; fix commit `cb35b40c8`.
