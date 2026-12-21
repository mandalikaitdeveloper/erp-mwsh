# L602 — A confirmation question keeps the versions it showed

Date: 2026-12-21 · Area: frontend · Source: review · Status: active
Keywords: confirmation, question, stale, reload, version, reference, ConfirmDialog, BR3

## Symptom

The CODE reviewer found F1 (high). The 110% question kept only its item list. After a reload, "Simpan" sent the newest versions and references, which the user had not seen.

## Cause

The question state held the answer, not the data it was asked about. The send read the current Incoming at click time.

## Rule

Store the versions a confirmation question showed; close it when a reload changes them.

## Guard

UI test "a reload that changes the version closes the open question" in `apps/web/src/test/qc/incoming/incoming-receive-dialog.test.tsx`. None yet in a skill; follow-up for the next fold: `frontend-forms` → server errors and dialogs.

## Evidence

Review `docs/reviews/2026-12-21-qc-receive-quantity-difference-code-fe-r1.md` finding FE1-01; fix in `incoming-receive-dialog.tsx` (`AboveToleranceQuestion`).
