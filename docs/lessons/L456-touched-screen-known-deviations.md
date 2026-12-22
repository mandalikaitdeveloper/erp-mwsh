# L456 — A touched screen adopts its known deviation

Date: 2026-12-04 · Area: docs · Source: review · Status: active
Keywords: known deviations, DESIGN.md, DS-M07, FS12, touched dialog, outcome, design, ui.md

## Symptom

The DESIGN reviewer found F10 (medium): the design added a line to the "Keputusan Kualitas" dialog and did not plan its lost-answer states.

## Cause

The author treated the change as a display delta. `docs/DESIGN.md:931` lists that dialog as a known deviation of DS-M07 and says to adopt DS-M07 and FS12 when the dialog is touched. The author did not read that table for the touched file.

## Rule

Before a design touches an existing screen, grep `docs/DESIGN.md` Known Deviations for its file; plan the listed adoption.

## Guard

None yet. Follow-up for the next lessons fold: add the line to `.agents/skills/frontend-design/SKILL.md`, step 6 (Define the states). A skill edit needs its own `docs/` branch and review (flow §2.0).

## Evidence

Review `docs/reviews/2026-12-04-qc-sampling-standard-design-r1.md` finding F10. The fix is the row "Keputusan Kualitas dialog (touched)" in `docs/modules/qc/sampling-standard/ui.md`.

Repeated on 2026-12-22 in a plan mini, which has no design step: `docs/reviews/2026-12-22-qc-error-focus-code-r1.md`, A-F1 and B-F1.
A plan that edits a dialog needs the same search.
