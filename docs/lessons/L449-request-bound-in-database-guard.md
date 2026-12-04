# L449 — A request bound that the database must repeat

Date: 2026-12-04 · Area: database · Source: review · Status: active
Keywords: bound, limit, ranges, publish guard, direct SQL, copy, C01, S22, D13, design

## Symptom

The DESIGN reviewer found F29 (medium). The request allows 50 ranges. The publish guard of the database asked only for one range or more. A direct write could publish 51 ranges, and a copy of that version could never be saved.

## Cause

The author saw the limit as a cost bound of the request, not as an invariant of a published version. A later read and the copy both depend on it.

## Rule

Repeat a request size bound in the database guard when a later read or copy depends on it.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-database/SKILL.md`, in the constraint section. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r2.md` finding F29. The fix is the publish guard in `docs/modules/qc/sampling-standard/data.md` → Data rules and AB10 of the README.
