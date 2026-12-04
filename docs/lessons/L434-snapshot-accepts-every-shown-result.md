# L434 — A snapshot accepts every shown result

Date: 2026-12-04 · Area: database · Source: review · Status: active
Keywords: snapshot, CHECK, bound, limit, decision, insert fails, D13, S22, full inspection

## Symptom

The DESIGN reviewer found F6 (high): a full-inspection limit without a maximum let the plan show a sample of 1.000.001 units, and the snapshot CHECK allowed at most 1.000.000. The decision insert would fail.

## Cause

The author gave the snapshot table the CHECK rules of a matrix cell. The calculation can return a value that no cell holds: the lot quantity at a full inspection. The author did not trace each shown result to the stored row.

## Rule

Bound each input of a stored snapshot so its CHECK accepts every result that the read can show.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/feature-design/SKILL.md`, step 6 part B. A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r1.md` finding F6. The fix bounds `full_inspection_limit` and gives `lot_qty` its own type and CHECK (`docs/modules/qc/sampling-standard/data.md` → Models).
