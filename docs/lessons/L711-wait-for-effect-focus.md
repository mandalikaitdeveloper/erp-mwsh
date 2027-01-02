# L711 — Wait for the focus that an effect moves

Date: 2027-01-02 · Area: frontend · Source: verify · Status: active
Keywords: focus, activeElement, waitFor, useFocusFirstError, flaky, effect, refused-save, DS-O04

## Symptom

CI frontend-ui (1) on PR #1255 failed the AC14 focus assert of `hold-action-dialog.test.tsx`. Another textarea had the focus. The test passed 3 of 3 times locally.

## Cause

`useFocusFirstError` moves the focus in a passive effect after the render that shows the error (L590). The test awaited the error text and then asserted the focus at once. A probe found the focus not moved at the first moment the text showed, in 30 of 30 runs. The assert passed only when the effect ran before `waitFor` returned. CI load breaks that order. Eight more asserts checked a focus that moves after a refusal, in the same form.

## Rule

After an awaited refusal, assert the moved focus inside waitFor; the focus moves in an effect after the render.

## Guard

`frontend-testing` → Flaky or failing tests: the row for a focus check after an awaited refusal. No machine check: a bare focus assert is right when the focus moves in a click handler or must stay.

## Evidence

`docs/plans/2027-01-02-flaky-races-focus.md` (Design 3 and 4, T2); probe `/tmp/flaky-races-focus/probe.txt`; fix commits 1cab2a6a4 and fd13e614b; 3 runs of `test:ui src/test/qc/incoming` under CPU load passed.
