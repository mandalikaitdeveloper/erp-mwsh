# L018 — Check the screenshot against the chosen mockup

Date: 2026-10-20 · Area: frontend · Source: user · Status: active
Keywords: screenshot, mockup, header

## Symptom

The user chose a mockup with one KONDISI header above GOOD | REJECT and every other header on one row. The first build put every other header on the second row under an empty band. The agent reported the screenshot as "rapi"; the user answered "buset kenapa di atas begitu salah".

## Cause

TanStack Table emits a placeholder header for an ungrouped column in every header row above the leaf row. The grid rendered those placeholders as empty cells. The agent checked that the group rendered, not that the result matched the mockup the user had selected.

## Rule

Before you report a UI change, compare the screenshot with the mockup the user chose, cell by cell.

## Guard

`apps/web/src/test/components/table/data-table-grid.test.tsx` → "spans grouped headers and footers" asserts `rowspan="2"` on the ungrouped header. `frontend-verify` → Notes → browser: compare the screenshot with the chosen mockup before the report.

## Evidence

Commits `0562c0e5` (wrong band) and `c50464e8` (fix(web): span ungrouped leaf headers across grouped header rows), PR #152.
