# L134 — One-field dialog forms and the real 422 body

Date: 2026-11-12 · Area: frontend · Source: review · Status: active
Keywords: react-hook-form, handleApiFormError, 422, details, dialog, FF01, FF06, mock

## Symptom

The frontend CODE review r1 of the RM notes branch (AGY, F1 high) found that `rm-note-dialog.tsx`
kept the text in `useState` and showed `error.message`. A real 422 from the backend says only
"Validasi gagal"; the field reason sits in `body.details`. The user would see "Validasi gagal" and
no field message.

## Cause

The dialog has one field, so the author treated it as too small for `react-hook-form` (FF01). The
test mocked `new ApiClientError(422, "Catatan maksimal 2000 karakter")`, a body the backend never
sends. So the test passed and hid the gap.

## Rule

Build even a one-field dialog with useForm and handleApiFormError; mock 422 errors with the backend details body.

## Guard

`apps/web/src/test/forecast/rm-note/components/rm-note-dialog.test.tsx` now sends
`{ message: "Validasi gagal", details: [{ path: ["text"], ... }] }` and expects the field message.
Follow-up: a `frontend-testing` patterns line for the 422 mock shape.

## Evidence

`docs/reviews/2026-11-11-rm-notes-code-fe-r1.md`; validator body in `apps/api/src/lib/validator.ts:15`.
