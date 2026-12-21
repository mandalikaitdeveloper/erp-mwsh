# L586 — Test print CSS by its computed effect

Date: 2026-12-19 · Area: frontend · Source: review · Status: active
Keywords: print, css, media, getComputedStyle, jsdom, display, print-report, test, FQ01

## Symptom

Finding F11 (low) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-fe-r3.md`: the print gate test matched the text of the rule that hides the BA.
With the rule that shows the waiting note deleted, a manual print gave an empty page, and the test still passed.

## Cause

jsdom applies only screen media, so the test read the CSS as text. A text match checks one rule and cannot see that another
rule is missing.

## Rule

Test a print CSS rule by its computed display in a print view; a text match misses a deleted rule.

## Guard

`print-report-photo-load.test.ts` renames `@media print` to `@media screen` and reads `getComputedStyle(...).display` of the
note and the BA parts.

## Evidence

The fix commit of CODE fe r3; break-run with three CSS rules removed one at a time: each fails a test.
