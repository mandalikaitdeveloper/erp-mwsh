# L373 — A hidden form field sends its loaded value

Date: 2026-11-30 · Area: frontend · Source: security · Status: active
Keywords: hidden

## Symptom

fe security F1 (low): the RM item form hid the Others checkbox while the flag was false, but a value the user changed before the flag flipped was still sent on save.

## Cause

Hiding a react-hook-form field does not reset its value; the submit step sent the current form value.

## Rule

When a flag hides a form field, submit its loaded value, not the current form value.

## Guard

`rm-item-form.test.tsx` → "sends the loaded is_others when the flag turns false after the user ticked Others (security F1)". Fold target: `frontend-forms` (hidden fields).

## Evidence

`docs/reviews/2026-11-30-item-issuance-mode-fe-security.md` F1; fix commit 9a88bc794.
