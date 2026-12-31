# L698 — MonthPicker keeps the old year after Back

Date: 2026-12-31 · Area: frontend · Source: review · Status: active
Keywords: MonthPicker, viewYear, url-state, back, forward, remount, key

## Symptom

On `/purchase/payment`, the user picked November 2027 and pressed Back. The control showed November 2026, but its panel stayed on 2027. The next pick sent `2027-12`.

## Cause

`MonthPicker` copies the year of `value` into `viewYear` state only when it mounts. The URL changed the value later, and the caller kept one `key`. An own pick must not remount it, or the focus is lost.

## Rule

Mount MonthPicker again when its month changes from outside; it reads the shown year only at mount.

## Guard

`apps/web/src/test/purchase/payment/payment-page.test.tsx` → "Back and Forward across years move the picker year". Pattern: `MonthFilter` in `payment-filters.tsx`. `frontend-ui` → Tables names the rule.

## Evidence

CODE review r1 (fe), F1, in `docs/reviews/2026-12-31-purchase-payment-month-filter-code-fe-r1.md`. Fixed in `d1bf187a2`.
