# L326 — Screen decisions before Elements

Date: 2026-11-27 · Area: process · Source: user · Status: active
Keywords: frontend-design, Fiori, ui.md, feature-design, Screen Patterns, DS-F, side panel

## Symptom

The user asked: "Sepertinya UI/UX tidak anda terapkan standar best practice dari SAP fiori ya?" An audit of the built item screens found 20 MUST and 12 SHOULD violations of the DESIGN.md
Screen Patterns.

## Cause

`feature-design` step 3 says to load `frontend-design` for the floorplan of each screen. The design session skipped that load.
It wrote the `ui.md` Elements tables from the old FG and RM screens, so no screen decision met the patterns.

## Rule

Write the ui.md Screen design decisions from frontend-design before any Elements table.

## Guard

`docs/modules/item/ui.md` now has the "Screen design decisions" table. The existing guard is `feature-design` step 3.
Follow-up at the next fold: a step 6 part A checklist item, "ui.md has a Screen design decisions table".

## Evidence

Audit `/tmp/items-fg-rm/fiori-audit.md`; design change `d6bcc6e25`; fixes T13–T17 in
`docs/plans/2026-11-27-item-fg-builder.md` note N10; review `docs/reviews/2026-11-28-item-ui-design-r1.md`.
