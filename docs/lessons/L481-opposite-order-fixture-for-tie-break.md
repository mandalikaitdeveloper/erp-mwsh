# L481 — Opposite-order fixture for an ordering rule

Date: 2026-12-04 · Area: backend · Source: review · Status: active
Keywords: order by, tie-break, effective date, version number, fixture, BR6, active version, sort

## Symptom

The PLAN reviewer found F19 (medium). Every fixture of BR6 gave the highest version number to the latest effective date. A reader that orders by the number first would pass each case.

## Cause

The cases came from the AC rows only. No case asked which wrong implementation still passes.

## Rule

Test an ordering rule with a fixture whose tie-break order is opposite to its main order.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/backend-testing/SKILL.md`. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-plan-r2.md` finding F19. The fix is in cases T11.13 and T14.3: version 1 starts later than version 2.
