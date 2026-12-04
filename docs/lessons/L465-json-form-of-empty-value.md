# L465 — JSON form of an empty value

Date: 2026-12-04 · Area: docs · Source: review · Status: active
Keywords: null, empty, missing key, wire form, api.md, lot_max, open range, request bounds

## Symptom

The PLAN reviewer found F15 (medium). `api.md` said that `lot_max` is "empty" for the open range. The plan tested "an empty `lot_max`" and no document said which JSON value that is.

## Cause

The author wrote the bound in database words. A request has three forms of empty: the value null, a missing key, and an empty text.

## Rule

Before a plan tests an empty value, write its JSON form in api.md: null, a missing key, or text.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/module-documentation/templates/api.md`. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r2.md` finding F15. The fix is the `lot_max` row of `api.md` → Request bounds and cases T6.3 and T13.4.
