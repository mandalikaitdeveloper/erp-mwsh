# L084 — Take status codes from the catalog

Date: 2026-11-05 · Area: backend · Source: review · Status: active
Keywords: 400, 422, ERROR_HANDLING, H05, ValidationError, BadRequestError, status code, validate

## Symptom

In DESIGN round 1 the author kept 422 for business rules and moved Zod failures to 400, citing
`apps/api/docs/ERROR_HANDLING.md:39`. Round 3 showed that the binding catalog says the opposite.

## Cause

Two documents disagree. `ERROR_HANDLING.md:39` maps 422 to a domain rule and 400 to the route
validator. The catalog maps a Zod failure to 422 (`rules/api.md:117`) and a business rule to 400
(`rules/security.md:187`). `AGENTS.md` makes the catalog binding.

## Rule

Take HTTP status codes from the backend rule catalog; ERROR_HANDLING.md:39 contradicts it on 400 versus 422.

## Guard

none yet. Follow-up: a `docs/` branch that aligns `apps/api/docs/ERROR_HANDLING.md:39` with the
catalog.

## Evidence

`docs/reviews/2026-11-05-prodev-new-launching-design-r3.md` (F3 and the author disposition).
