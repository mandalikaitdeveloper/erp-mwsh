# L595 — Escape a number in print HTML too

Date: 2026-12-19 · Area: frontend · Source: review · Status: active
Keywords: escapeHtml, FS03, print, number, data-attribute, print-report, interpolation

## Symptom

Finding R2-01 (high, a MUST rule) of `docs/reviews/2026-12-19-qc-ba-number-photos-code-branch-r2.md`: the photo grid wrote `data-photos="${items.length}"` without `escapeHtml`.
The value was an array length, so no markup could enter, but FS03 has no exception for numbers.

## Cause

The fix added an attribute for the load script and treated a count as safe. The print skill names numbers in its escape rule.

## Rule

In a print builder, pass every interpolated value through escapeHtml, also a number such as a count.

## Guard

None yet: no gate reads the interpolations of a print builder. The attribute now uses `escapeHtml(items.length)`.

## Evidence

The fix commit of CODE branch r2.
