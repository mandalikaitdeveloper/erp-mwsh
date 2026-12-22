# L647 — Handle a manual form error in onInvalid too

Date: 2026-12-22 · Area: frontend · Source: review · Status: active
Keywords: react-hook-form, setError, onInvalid, handleSubmit, unregistered, file, focus

## Symptom

CODE r1 finding A-F2 (medium): the second save without a Packing List moved no focus. The new test failed: the focus stayed on the save button.

## Cause

`form.setError` on a field without a registered control stays in `formState.errors`. `handleSubmit` then calls `onInvalid`, not `onValid`, where the focus call stood.

## Rule

When a submit sets a manual error on an unregistered field, also handle onInvalid; the next submit skips onValid.

## Guard

The test "a second save without the Packing List focuses its button again" in `apps/web/src/test/qc/incoming/incoming-receive-focus.test.tsx`.

## Evidence

`docs/reviews/2026-12-22-qc-error-focus-code-r1.md`; the test failed before the fix.
