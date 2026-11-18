# L188 — No empty Postman query values

Date: 2026-11-18 · Area: docs · Source: review · Status: active
Keywords: postman, query, empty, min, 422

## Symptom

CODE branch r1 slice 9 (F1, F2, medium): the Postman List and Summary requests sent `search=` and `channel_codes=` with empty values. The API answers 422, because the query schema requires `.min(1)`.

## Cause

The records task generated the example query from a template that listed every optional key with an empty value.

## Rule

Disable an empty query item in a Postman example; a .min(1) query schema answers 422.

## Guard

none yet. Follow-up: `postman:validate` could flag an enabled empty query value.

## Evidence

`docs/reviews/2026-11-18-forecast-sales-analytics-code-branch-r1.md` (s9 F1, F2); fix in `f83091544`.
