# L675 — Run golden fixtures of a shared read

Date: 2026-12-29 · Area: process · Source: verify · Status: active
Keywords: golden fixture, shared read, PO detail, supplier_changes, cancel dialog, PO_CANCEL_DIALOG_RECORD, track, merge

## Symptom

The T59 merge of the PU2 track be-read went red: `test ./src/test/purchase/po` gave 2161 pass and 13 fail. All 13 failures were
in the golden cancel dialog file, because the PO detail now held the new `supplier_changes` field.

## Cause

be-read added `supplier_changes` to the PO detail. Another feature records that read as a golden fixture
(`po.cancel-dialog.integration` and its web twin). The track ran its own tests and the old detail tests, not the golden files.

## Rule

When a track adds a field to a shared read, run the golden fixture tests of that read first.

## Guard

None yet. Fold candidate: the task Verification line of `feature-plan`. A task that changes a shared read names its golden
fixture tests, API and web.

## Evidence

Plan ledger `docs/plans/2026-12-29-purchase-draft-flexibility.md`, row "merge T59": be-read `1ef111b96b` → `9d72be65c2`.
The fix `9261e64e23` recorded the fixture again with `PO_CANCEL_DIALOG_RECORD=1` (additive only). Then the file gave 14 pass and
the web twin 56 pass.
