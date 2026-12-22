# L612 — Assert the rendered toast, not the atom

Date: 2026-12-22 · Area: frontend · Source: review · Status: active
Keywords: toast, notificationAtom, sonner, provider, title-only, FQ02, DS-M01

## Symptom

CODE review round 2 of the fe track, R2-6: the test of the success toast passed, but no toast showed. The same defect was on `main` for every notification with only a title.

## Cause

The test read `notificationAtom`. The provider returned early for an empty message, so it never called `toast.success`.

## Rule

Render the notification provider in one test of each new toast; an atom assertion passes while nothing shows.

## Guard

The notification provider test covers a notification with only a title. Its file moved to the planned path in `11ad21a45`.

## Evidence

Finding `docs/reviews/2026-12-22-qc-hold-texts-code-fe-r2.md` R2-6; fix `f0e4a7b1c`.
