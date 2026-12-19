# L583 — Assert the focused element exactly

Date: 2026-12-19 · Area: frontend · Source: review · Status: active
Keywords: focus, activeElement, contains, toBe, DS-O04, vitest, testing-library, a11y

## Symptom

Finding F9 (low) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r2.md`: the test of the 5 + 0 photo focus asserted `document.activeElement?.contains(message)`. With the old focus query the
focus went to the body, and the body contains the message, so the regression still passed.

## Cause

`contains` checks an ancestor, not the focused element. The body and the dialog are ancestors of every message.

## Rule

Assert focus with toBe on the exact target element; activeElement.contains also passes when the body has focus.

## Guard

The test takes the message through the button's `aria-describedby` and asserts `expect(document.activeElement).toBe(message)`.

## Evidence

The fix commit of CODE fe r2; break-run with the old query `[aria-invalid=true]`: the test fails.
