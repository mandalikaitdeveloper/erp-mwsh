# L505 — A design that touches a write dialog checks the DS-M07 adoption row

Date: 2026-12-07 · Area: frontend · Source: review · Status: active
Keywords: DS-M07, FS12, uncertain outcome, lost answer, write dialog, adoption, known deviation, design

## Symptom

The F3 design (`feature/item-master-data-guards`) changed the unit form dialog and marked DS-M07 out of scope.
The DESIGN+PLAN review r1 (F1, medium) found that `docs/DESIGN.md` → adoption table requires DS-M07 when such a dialog is touched.

## Cause

The design read DS-M07 as a backlog item of the mutation outcome plan (B1–B6).
The adoption row covers every write dialog, not only the backlog families.

## Rule

Before a design changes a write dialog, read the DESIGN.md adoption rows; adopt each touched rule or ask.

## Guard

None yet. Check: `rg -n "when such a dialog is touched" docs/DESIGN.md` during `feature-design` step 1.

## Evidence

`docs/reviews/2026-12-07-item-master-data-guards-design-plan-r1.md` F1. The user chose adoption (BR9, AC10, AC11).
